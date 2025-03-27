import { Client, UserResolvable } from "discord.js";
import { createTransport } from "nodemailer";
import MentionProcessService from "./MentionProcessService.js";
import { getChannelNameForProxy } from "../../utils/Name.js";

const transporter = createTransport({
    sendmail: true,
    newline: "unix",
    path: "/usr/sbin/sendmail"
});

/**
 * {@link target} に指定されたユーザーに通知が発生するアクションが行われた場合、メール通知を行います。
 * @param client Discord.js クライアント
 * @param target 対象のユーザー
 */
export default async function MentionNotifyService(client: Client, target: UserResolvable): Promise<void> {
    return await MentionProcessService(client, target, async (message, content) => {
        await transporter.sendMail({
            from: `mirrei-agent+${message.author.username}@server`,
            to: "user@server",
            subject: `${getChannelNameForProxy(message.channel)} からの新規メンション`,
            text: `${message.author.globalName}: ${content}`,
            html: `${message.author.globalName}: ${content}`
        });
    });
}
