import { ChannelResolvable, ChannelType, Client, Events, UserResolvable } from "discord.js";

/**
 * 新しいサーバーに招待された際、招待コードを発行します。
 * @param client Discord.js クライアント
 * @param channel チャンネル
 */
export default function InviteService(client: Client, channel: ChannelResolvable): void {
    client.on(Events.GuildCreate, async guild => {
        const invitableChannel = (await guild.channels.fetch()).find(c => c?.type === ChannelType.GuildText);
        if (invitableChannel) {
            const invite = await guild.invites.create(invitableChannel ?? "", {
                maxUses: 1,
                reason: "エージェントが参加したため、エージェントのオーナーに招待を送信しました。",
            }).catch(console.error);

            if (invite) {
                const c = typeof channel === "string" ? await client.channels.fetch(channel) : channel;
                if (c?.isSendable()) {
                    c.send(invite.url);
                }
            }
        }
    });
}
