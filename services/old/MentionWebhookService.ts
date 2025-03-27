import { Client, UserResolvable } from "discord.js";
import { Threads } from "../../utils/Threads.js";
import MentionProcessService from "./MentionProcessService.js";
import { getChannelNameForProxy, getUserName } from "../../utils/Name.js";

/**
 * {@link target} に指定されたユーザーに通知が発生するアクションが行われた場合、Webhook 通知を行います。
 * @param client Discord.js クライアント
 * @param target 対象のユーザー
 * @param channelId チャンネル ID
 */
export default async function MentionWebhookService(client: Client, target: UserResolvable, ownerId: string, channelId: string): Promise<void> {
    const threads = new Threads(client, channelId);
    await threads.fetch();

    const webhook = (await threads.channel!.fetchWebhooks()).find(w => w.name === "Mirrei Agent: MentionWebhookService") ?? await threads.channel!.createWebhook({ name: "Mirrei Agent: MentionWebhookService" });

    return await MentionProcessService(client, target, async (message, content) => {
        if (message.channelId === channelId) return;
        if (message.channel.isThread() && message.channel.parent?.id === channelId) return;
        if (message.channel.isDMBased()) return;

        const thread = await threads.useThread(message.channelId, getChannelNameForProxy(message.channel));

        webhook.send({
            threadId: thread.id,
            username: getUserName(message.author),
            avatarURL: message.author.displayAvatarURL(),
            content: `${content}\n-# メンション対象者: <@${ownerId}>`
        });
    });
}
