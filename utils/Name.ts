import { Channel, ChannelType, PartialRecipient, PartialUser, User } from "discord.js";

/**
 * ユーザーの表示名を取得します。
 * @param user ユーザー
 */
export function getUserName(user?: User | PartialUser | PartialRecipient | null): string {
    if (!user) return "unknown user";

    if ("displayName" in user) {
        return user?.displayName ?? user?.globalName ?? user?.username ?? "unknown user";
    } else {
        return user.username;
    }
}

/**
 * プロキシで使用するチャンネル名を取得します。
 * @param channel チャンネル
 */
export function getChannelNameForProxy(channel?: Channel | null): string {
    if (!channel) return "unknown channel";

    if (channel.isDMBased()) {
        if (channel.type === ChannelType.DM) {
            return getUserName(channel.recipient);
        } else {
            return channel.recipients.map(getUserName).join(", ");
        }
    } else {
        return `${channel.guild.name} #${channel.name}`;
    }
}
