import { BaseChannel, Channel, Client, DMChannel, Events, Guild, GuildChannel, InteractionReplyOptions, Message, MessageEditOptions, MessageFlags, MessagePayloadOption, ReactionUserManager, SendableChannels, Snowflake, TextChannel, ThreadChannel, User, UserResolvable, Webhook } from "discord.js";
import { Threads } from "../utils/Threads.js";
import { getChannelNameForProxy, getUserName } from "../utils/Name.js";

/** Bot からも Webhook からも送信可能なメッセージオブジェクト */
type UniversalMessagePayload = Exclude<MessagePayloadOption, MessageEditOptions | InteractionReplyOptions>;

interface MessageForwardServiceOptions {

    /**
     * 転送元ユーザー。
     * このユーザーか、Bot あるいはそのどちらかが属するロールにメンションされたメッセージを転送します。
     */
    forwardFrom: UserResolvable | UserResolvable[];

    /**
     * ポータルに転送されたメッセージに対して、常にメンションを付与するユーザー
     */
    forwardTo: UserResolvable | UserResolvable[];

    /**
     * 常に転送しないユーザー・グループ・サーバー・チャンネルのID
     */
    ignores?: Snowflake[];

    /**
     * 常に転送するユーザー・グループ・サーバー・チャンネルのID
     */
    notices?: Snowflake[];

    /** ポータルチャンネル */
    channel: {
        /** DM をプロキシするポータルチャンネル */
        dm: Snowflake;

        /** サーバーをプロキシするポータルチャンネル */
        server: Snowflake;
    };

    /** Webhook の名前 */
    webhookName?: string;

}

/**
 * 非同期処理で文字列を置き換えます。
 * @param from 置き換える文字列
 * @param regex 置き換えパターン
 * @param func 置き換え後の文字列を提供する関数
 */
async function replaceAsync(from: string, regex: RegExp, func: (...args: string[]) => Promise<string>) {
    const regexResult = regex.exec(from);
    if (regexResult) {
        return from.replaceAll(regexResult[0], await func(...regexResult.slice(1)));
    }
    return from;
}

/**
 * Webhook を使用することを宣言します。
 * @param channel チャンネル
 */
async function useWebhook(channel: TextChannel, webhookName: string = "Forward Webhook"): Promise<Webhook> {
    const webhook = (await channel.fetchWebhooks()).find(w => w.name === webhookName);
    if (webhook) return webhook;

    return await channel.createWebhook({ name: webhookName });
}

/**
 * ユーザーをスレッドに参加させます。
 * @param thread スレッド
 * @param users ユーザー
 */
async function joinUsersToThread(thread: ThreadChannel, users: UserResolvable | UserResolvable[]): Promise<void> {
    await Promise.all([users].flat().map(u => thread.members.add(u)));
}

/**
 * ソースに関連するオブジェクトの ID をすべて列挙します。
 */
function getId(source: Message | Channel | User | Guild | string): string[] {
    if (source instanceof Message) {
        if (source.guildId) {
            return [source.id, source.author.id, source.channelId, source.guildId];
        } else {
            return [source.id, source.author.id, source.channelId];
        }
    } else if (source instanceof ThreadChannel) {
        if (source.parentId) {
            return [source.id, source.guildId, source.parentId];
        } else {
            return [source.id, source.guildId];
        }
    } else if (source instanceof GuildChannel) {
        return [source.id, source.guildId];
    } else if (source instanceof BaseChannel) {
        return [source.id];
    } else if (source instanceof User) {
        return [source.id];
    } else {
        return [];
    }
}

/**
 * {@link target} に指定されたユーザーに通知が発生するアクションが行われた場合、別チャンネルに通知します。
 * また、別チャンネルに投稿が行われた際に、その投稿を転送します。
 *
 * @param client Discord.js クライアント
 * @param options オプション
 */
export default async function ForwardService(client: Client, options: MessageForwardServiceOptions): Promise<void> {
    /**
     * 無視リストに対象のオブジェクトが格納されていないか調べます。
     * @param source 検査対象のオブジェクト
     */
    function canForward(source: Message | Channel | User | Guild | string): boolean {
        if (typeof source === "string") {
            return !(options.ignores ?? []).includes(source);
        } else {
            return getId(source).every(canForward);
        }
    }
    /**
     * 常に転送するリストに対象のオブジェクトが格納されているか調べます。
     * @param source 検査対象のオブジェクト
     */
    function mustForward(source: Message | Channel | User | Guild | string): boolean {
        if (typeof source === "string") {
            return (options.notices ?? []).includes(source);
        } else {
            return getId(source).some(mustForward);
        }
    }

    /**
     * 指定されたメッセージが参加しているチャンネルに投稿されており、ポータルチャンネルに転送するべきかどうかを判定します。
     * @param message メッセージ
     */
    function shouldForwardToPortal(source: Message | Channel): boolean {
        if (mustForward(source)) return true;
        if (!canForward(source)) return false;

        if (source instanceof Message) {
            // NOTE: DM であるか確認する
            if (source.channel.isDMBased()) return true;
            // NOTE: everyone メンションを確認する
            if (source.mentions.everyone) return true;
            // NOTE: Bot のユーザーメンションを確認する
            if (source.mentions.has(client.user!)) return true;
            // NOTE: 転送元ユーザーのユーザーメンションを確認する
            if (forwardFrom.some(u => source.mentions.has(u))) return true;

            // NOTE: ロールメンションを確認する
            return source.mentions.roles.some(role =>
                role.members.some(member =>
                    forwardFrom.some(user => user.id === member.id)
                )
            );
        } else {
            // NOTE: DM であるか確認する
            if (source.isDMBased()) return true;

            // NOTE: Threads を確認する
            return dmThreads.hasThread(source.id) || serverThreads.hasThread(source.id);
        }
    }
    /**
     * 指定されたメッセージがポータルチャンネルに投稿されており、参加しているチャンネルに転送するべきかどうかを判定します。
     * @param channel チャンネル
     */
    function shouldForwardToPublic(source: Message | Channel): boolean {
        const channel = source instanceof Message ? source.channel : source;
        if (channel.isThread()) {
            if (dmThreads.channel?.id === channel.parentId) return true;
            if (serverThreads.channel?.id === channel.parentId) return true;
        }
        return false;
    }
    /**
     * ポータルチャンネルの {@link ThreadChannel} からパブリックチャンネルを取得します。
     *
     * @param thread ポータルチャンネルのスレッド
     */
    async function getPublicChannel(thread: ThreadChannel): Promise<SendableChannels> {
        const data = thread.name.replace(/^.* \(([0-9]+)\)$/, "$1");
        if (!/^[0-9]+$/.test(data)) throw new Error("不正なスレッド名です");

        try {
            return await (await client.users.fetch(data)).createDM();
        } catch {
            const channel = await client.channels.fetch(data);
            if (channel?.isSendable()) return channel;
        }

        throw new Error("パブリックチャンネルが見つかりませんでした");
    }
    /**
     * メッセージを相互送信できる形式に変換します。
     * @param message メッセージ
     */
    async function convertMessage(message: Message): Promise<UniversalMessagePayload> {
        let content = message.content;
        content = await replaceAsync(content, /<@&(\d+?)>/, async id => `<@&${(await message.guild?.roles.fetch(id))?.name ?? "?"}>`);
        content = await replaceAsync(content, /<@(\d+?)>/, async id => `<@${getUserName(await client.users.fetch(id))}>`);

        return {
            content,
            username: getUserName(message.author),
            avatarURL: message.author.displayAvatarURL(),
            embeds: message.embeds,
            components: message.components,
            files: Array.from(message.attachments.values()),
            stickers: Array.from(message.stickers.values()),
        };
    }

    const forwardFrom = await Promise.all([options.forwardFrom].flat().map(u => client.users.fetch(u)));

    const dmThreads = new Threads(client, options.channel.dm);
    const serverThreads = new Threads(client, options.channel.server);
    await Promise.all([dmThreads.fetch(), serverThreads.fetch()]);

    if (!(dmThreads.channel instanceof TextChannel && serverThreads.channel instanceof TextChannel)) {
        throw new Error("指定するチャンネルはすべて純粋なテキストチャンネルである必要があります");
    }

    const dmWebhook = await useWebhook(dmThreads.channel!, "ForwardService: DM");
    const serverWebhook = await useWebhook(serverThreads.channel!, "ForwardService: Server");

    client.on(Events.MessageCreate, async message => {
        // NOTE: 投稿者がこの Bot もしくは Webhook でないか確認する
        if (message.author?.id === client.user?.id) return;
        if (message.webhookId === dmWebhook.id) return;
        if (message.webhookId === serverWebhook.id) return;

        if (shouldForwardToPublic(message)) {
            // NOTE: パブリックに転送する

            const channel = await getPublicChannel(message.channel as ThreadChannel);
            channel.send(await convertMessage(message)).catch(reason => {
                if (reason.code === 50035) {
                    message.channel.send("-# :warning: 文字数が多すぎるため、送信できませんでした。");
                } else {
                    message.channel.send("-# :warning: システムエラーが発生しました。");
                    console.error(reason);
                }
            });
        } else if (shouldForwardToPortal(message)) {
            // NOTE: ポータルに転送する

            const threads = message.channel.isDMBased() ? dmThreads : serverThreads;
            const webhook = message.channel.isDMBased() ? dmWebhook : serverWebhook;
            const userOrChannelId = message.channel instanceof DMChannel ? message.author.id : message.channel.id;
            const thread = await threads.useThread(userOrChannelId, getChannelNameForProxy(message.channel));
            await joinUsersToThread(thread, options.forwardTo);

            webhook.send({
                threadId: thread.id,
                ...await convertMessage(message)
            }).catch(reason => {
                function send(textForAll: string, textForUser?: string) {
                    message.channel.send(`-# :warning: ${textForAll}${textForUser ?? ""}`);
                    thread.send(`-# :warning: ${textForAll}`);
                }

                if (reason.code === 40005) {
                    send("添付されたオブジェクトが大きすぎるため、転送できませんでした。", "お手数ですが、分割していただくか、ファイル共有サービスなどを利用してください。");
                } else if (reason.code === 50035) {
                    send("文字数が多すぎるため、送信できませんでした。", "分割してやり直してください。");
                } else if (reason.code === 50006) {
                    send("文字列が空のため、転送できませんでした。");
                } else {
                    message.channel.send("-# :warning: システムエラーが発生しました。");
                    thread.send("-# :warning: システムエラーが発生しました。").then(() => {
                        if (typeof reason["toString"] === "function") thread.send(reason.toString());
                    });
                    console.error(reason);
                }
            });
        }
    });

    client.on(Events.TypingStart, async typing => {
        // NOTE: 投稿者がこの Bot でないか確認する
        if (typing.member?.id === client.user?.id) return;

        if (shouldForwardToPublic(typing.channel)) {
            // NOTE: パブリックに転送する

            const channel = await getPublicChannel(typing.channel as ThreadChannel);
            channel.sendTyping().catch(() => {});
        } else if (shouldForwardToPortal(typing.channel)) {
            // NOTE: ポータルに転送する

            const userOrChannelId = typing.channel instanceof DMChannel ? typing.user.id : typing.channel.id;
            const threads = typing.channel.isDMBased() ? dmThreads : serverThreads;
            const thread = await threads.getThread(userOrChannelId);
            thread?.sendTyping().catch(() => {});
        }
    });

    client.on(Events.MessageReactionAdd, async (reaction, user) => {
        // NOTE: 投稿者がこの Bot でないか確認する
        if (user.id === client.user?.id) return;

        if (shouldForwardToPortal(reaction.message.channel)) {
            // NOTE: ポータルに転送する

            // NOTE: 2026/04/24 めっちゃ突貫工事！
            const userOrChannelId = reaction.message.channel instanceof DMChannel ? user.id : reaction.message.channel.id;
            const threads = reaction.message.channel.isDMBased() ? dmThreads : serverThreads;
            const thread = await threads.getThread(userOrChannelId);
            thread?.send({
                content: `-# :information_source: ${getUserName(user)} がリアクション ${reaction.emoji.toString()} を追加しました。`,
                flags: MessageFlags.SuppressNotifications,
            }).catch(() => {});
        }
    });
}
