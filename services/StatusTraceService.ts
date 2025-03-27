import { ActivityType, Client, Events, GuildMember, PresenceStatus, UserResolvable } from "discord.js";

/**
 * {@link target} に指定されたユーザーのステータスをトレースします。
 * @param client Discord.js クライアント
 * @param target 対象のユーザー
 */
export default async function StatusTraceService(client: Client, target: UserResolvable): Promise<void> {
    /**
     * {@link UserResolvable} から、{@link GuildMember} を取得します。
     * @param user ユーザー
     */
    async function getMemberFromUser(user: UserResolvable): Promise<GuildMember | null> {
        const guilds = Array.from(client.guilds.valueOf().values());

        for (const guild of guilds) {
            const member = await guild.members.fetch(user);

            if (member) {
                return member;
            }
        }
        return null;
    }
    /**
     * ステータスを変更します。
     * @param status 変更したいステータス
     */
    function setStatus(status: PresenceStatus): void {
        if (status === "online") {
            client.user?.setStatus("online");
            client.user?.setActivity("即時通知を受け取れます", { type: ActivityType.Custom });
        } else {
            client.user?.setStatus("idle");
            client.user?.setActivity("遅れて通知を受け取れます", { type: ActivityType.Custom });
        }
    }

    const targetMember = await getMemberFromUser(target);
    client.on(Events.PresenceUpdate, (oldPresence, newPresence) => {
        if (newPresence.userId !== targetMember?.id) return;
        setStatus(newPresence.status);
    });
    setStatus(targetMember?.presence?.status ?? "offline");

    function exit() { client.user?.setStatus("invisible"); }
    process.on("SIGINT", exit);
    process.on("SIGTERM", exit);
}
