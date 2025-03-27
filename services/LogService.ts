import { ChannelResolvable, Client, SendableChannels } from "discord.js";

/**
 * このエージェントのログを Discord チャンネルに出力します。
 * @param client Discord.js クライアント
 * @param channelId チャンネル
 */
export default async function LogService(client: Client, channelId: ChannelResolvable): Promise<void> {
    const channel = typeof channelId === "string" ? await client.channels.fetch(channelId) : channelId;
    if (!channel) throw new Error(`LogService: チャンネル ${channelId} が見つかりませんでした`);
    if (!channel.isSendable()) throw new Error(`LogService: チャンネル ${channelId} はテキストが送信可能なチャンネルではありません`);

    channel.send("エージェントは正常に起動しました。");

    async function onExit(signal: string) {
        await (channel as SendableChannels).send(`エージェントは ${signal} によって停止されました。`);
        client.destroy();
        process.exit(0);
    }
    process.on("SIGINT", onExit);
    process.on("SIGTERM", onExit);
}
