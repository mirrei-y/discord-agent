import { Client, Events, Guild, Message, UserResolvable } from "discord.js";

/**
 * {@link target} に指定されたユーザーに通知が発生するアクションが行われた場合、指定された関数を実行します。
 * @param client Discord.js クライアント
 * @param target 対象のユーザー
 * @param callback コールバック
 */
export default async function MentionProcessService(client: Client, target: UserResolvable, callback: (message: Message, content: string) => any): Promise<void> {
    const targetUser = await client.users.fetch(target);

    /**
     * {@link Message} に、指定されたユーザーが所属しているロールへのメンションが含まれるかどうかを確認します。
     * @param message メッセージ
     * @param user ユーザー
     */
    async function isIncludedRole(message: Message, user: UserResolvable) {
        if (!message.guild) return false;

        const me = await message.guild.members.fetch(user);
        return message.mentions.roles.intersect(me.roles.valueOf()).size > 0;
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
     * ロール名を取得します。
     * @param guild サーバー
     * @param id ロールID
     */
    async function getRoleNameFromId(guild: Guild, id: string): Promise<string> {
        return (await guild.roles.fetch(id))?.name ?? "Unknown guild";
    }
    /**
     * ユーザー名を取得します。
     * @param id ユーザーID
     */
    async function getUserNameFromId(id: string): Promise<string> {
        const user = await client.users.fetch(id);
        return user.displayName ?? user.globalName ?? user.username;
    }

    client.on(Events.MessageCreate, async message => {
        if (message.mentions.everyone || message.mentions.users.has(client.user!.id) || message.mentions.users.has(targetUser.id) || await isIncludedRole(message, target)) {
            let messageContent = message.content;
            messageContent = await replaceAsync(messageContent, /<@&(\d+?)>/, async id => `<@&${await getRoleNameFromId(message.guild!, id)}>`);
            messageContent = await replaceAsync(messageContent, /<@(\d+?)>/, async id => `<@${await getUserNameFromId(id)}>`);

            callback(message, messageContent);
        }
    });
}
