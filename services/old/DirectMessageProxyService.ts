import { Client, DMChannel, Events, ThreadChannel } from "discord.js";
import { Threads } from "../../utils/Threads.js";
import { getUserName } from "../../utils/Name.js";

/**
 * DM に受信したメッセージを、指定したチャンネルに転送します。
 * ユーザーごとにスレッドが作成されます。
 *
 * @param client Discord.js クライアント
 * @param channelId チャンネル ID
 */
export default async function DirectMessageProxyService(client: Client, channelId: string): Promise<void> {
    const threads = new Threads(client, channelId);

    /**
     * {@link ThreadChannel} から DM チャンネルを取得します。
     *
     * @param thread スレッドチャンネル
     */
    async function getDmChannel(thread: ThreadChannel): Promise<DMChannel> {
        const userId = thread.name.replace(/^.* \(([0-9]+)\)$/, "$1");
        if (!/^[0-9]+$/.test(userId)) throw new Error("不正なスレッド名です");

        const user = await client.users.fetch(userId);
        return await user.createDM();
    }

    client.on(Events.MessageCreate, async message => {
        if (message.author.bot) return;
        try {
            if (message.channel.isDMBased()) {
                await (await threads.useThread(message.author.id, getUserName(message.author))).send({
                    content: message.content,
                    embeds: message.embeds,
                    stickers: Array.from(message.stickers.values()),
                    components: message.components,
                    files: Array.from(message.attachments.values())
                });
            } else if (threads.threads.includes(message.channel as any)) {
                await (await getDmChannel(message.channel as any)).send({
                    content: message.content,
                    embeds: message.embeds,
                    stickers: Array.from(message.stickers.values()),
                    components: message.components,
                    files: Array.from(message.attachments.values())
                });
            }
        } catch (e) {
            console.error(e);
            message.channel.send({
                embeds: [{
                    color: 0xff0000,
                    description: "申し訳ありません。システムエラーが発生しました。\n\n画像等は現状送信することができません。\n直接DMで送信するようお願いいたします。\n\nこのエラーは実装上の都合により収集されていません。\n会話に支障が出る場合は、直接このエラーが出た旨をお伝えください。",
                    footer: { text: "Mirrei Agent" },
                    timestamp: new Date().toISOString(),
                }]
            });
        }
    });
    client.on(Events.TypingStart, async typing => {
        if (typing.user.bot) return;
        if (typing.channel.isDMBased()) {
            (await threads.useThread(typing.user.id, getUserName(typing.user))).sendTyping().catch(() => {});
        } else if (threads.threads.includes(typing.channel as any)) {
            (await getDmChannel(typing.channel as any)).sendTyping().catch(() => { });
        }
    });

}
