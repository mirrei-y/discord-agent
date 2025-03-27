import { readFile, writeFile } from "node:fs/promises";
import { ActionRowBuilder, ApplicationIntegrationType, ButtonBuilder, ButtonStyle, Client, Colors, Events, InteractionResponse, MessageActionRowComponentBuilder, RepliableInteraction, SlashCommandBuilder, User } from "discord.js";

// TODO: import scheduler from "node-schedule";

interface WorkingTimerServiceOptions {

    /**
     * ユーザーエイリアス。
     * 配列に設定されたユーザーIDを持つユーザーの業務時間は、キーに設定されたユーザーIDを持つユーザーの業務時間として扱われます。
     */
    aliases?: Record<string, string[]>;

    /**
     * 業務時間を保存するファイルのパス。
     * 無効にすることができます。
     */
    dataPath?: string;

    /**
     * アラートを出す業務時間。
     * 無効にすることができます。
     */
    alertSeconds?: number;

}

export const WorkingTimerServiceCommands = [
    new SlashCommandBuilder()
        .setName("startw")
        .setDescription("業務セッションを開始する")
        .toJSON(),
    new SlashCommandBuilder()
        .setName("getw")
        .setDescription("業務時間を表示する")
        .toJSON(),
    new SlashCommandBuilder()
        .setName("addw")
        .setDescription("業務時間を手動で加算する")
        .addIntegerOption(option => option
            .setName("duration")
            .setDescription("加算する秒数")
            .setRequired(true)
            .setMinValue(0)
        )
        .toJSON(),
    new SlashCommandBuilder()
        .setName("subw")
        .setDescription("業務時間を手動で削除する")
        .addIntegerOption(option => option
            .setName("duration")
            .setDescription("減算する秒数")
            .setRequired(true)
            .setMinValue(0)
        )
        .toJSON(),
];

/**
 * 週が始まる日。0～6で日曜日～土曜日を表します。
 */
const WEEK_START_DAY = 0;

type History = {
    user: string;
    startedAt: number;
    stoppedAt: number;
    isSession: boolean;
};

let globalOptions: WorkingTimerServiceOptions | null = null;

let histories: History[] = [];
let timers: Map<User, {
    timeout?: NodeJS.Timeout;
    interaction: InteractionResponse | Pick<InteractionResponse, "createdAt">;
}> = new Map();

/**
 * 今週の開始時間（秒）を算出します。
 */
function getWeekStartTime(): number {
    const d = new Date();

    // 今日経過した秒数
    const elapsedDayTime = new Date().setHours(0, 0, 0, 0);
    // 今週の日曜日0時から今まで経過した秒数
    const elapsedWeekTime = Math.floor(86400 * ((7 + d.getDay() - WEEK_START_DAY % 7) % 7)) + elapsedDayTime;
    // 今週が始まった時間
    const weekStartTime = d.getTime() - elapsedWeekTime;

    return weekStartTime;
}

/**
 * 指定されたユーザーが今週業務を行った時間（秒）を算出します。
 * @param user ユーザー
 */
function getWeeklyWorkingDuration(user: User): number {
    const weekStartTime = getWeekStartTime();
    return histories.filter(h => h.user === getUserId(user) || h.user === user.id && h.startedAt > weekStartTime / 1000).map(h => h.stoppedAt - h.startedAt).reduce((a, b) => a + b, 0);
}

/**
 * ユーザーIDを取得します。
 * この関数はエイリアス設定を考慮します。
 * @param user ユーザー
 */
function getUserId(user: User): string {
    for (const [master, slaves] of Object.entries(globalOptions?.aliases ?? {})) {
        if (slaves.includes(user.id)) {
            return master;
        }
    }
    return user.id;
}

/**
 * 期間（秒）をフォーマットします。
 * @param duration 期間
 */
function formatDuration(duration: number): string {
    const hours = Math.floor(duration / 3600);
    const minutes = Math.floor(duration % 3600 / 60);
    const seconds = Math.floor(duration % 3600 % 60);

    let result: string[] = [];
    if (hours > 0) result.push(`${hours}時間`);
    if (minutes > 0) result.push(`${minutes}分`);
    result.push(`${seconds}秒`);
    return result.join(" ");
}

/**
 * 勤怠タイマーを開始します。
 * @param user ユーザー
 * @param interaction インタラクション
 */
async function startTimer(user: User, interaction?: RepliableInteraction): Promise<void> {
    if (timers.has(user)) return;

    const response = await interaction?.reply({
        embeds: [
            {
                author: {
                    name: user.displayName,
                    icon_url: user.avatarURL() ?? undefined,
                },
                description: "業務を開始しました。",
                color: Colors.Yellow,
                fields: [
                    { name: "今週の累計業務時間", value: formatDuration(getWeeklyWorkingDuration(user)) },
                ],
                timestamp: new Date().toISOString(),
            }
        ],
        components: [
            new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
                new ButtonBuilder()
                    .setCustomId("stopw")
                    .setLabel("業務終了")
                    .setStyle(ButtonStyle.Success)
            ),
        ],
    });

    const alertUntilSeconds = globalOptions?.alertSeconds ?? -1 - getWeeklyWorkingDuration(user) * 1000;
    timers.set(user, {
        timeout: alertUntilSeconds < 0 ? undefined : setTimeout(() => {
            if (!interaction?.channel?.isSendable()) return;
            interaction.channel.send({
                target: user,
                embeds: [{
                    author: {
                        name: interaction.user.displayName,
                        icon_url: interaction.user.avatarURL() ?? undefined,
                    },
                    description: `設定された週の最大業務時間 ${formatDuration(globalOptions!.alertSeconds!)} を超えました。\n業務を中断してください。`,
                    color: Colors.Yellow
                }]
            })
        }, alertUntilSeconds * 1000),
        interaction: response ?? { createdAt: new Date() },
    });
}

/**
 * 勤怠タイマーを終了します。
 * @param user ユーザー
 * @param interaction インタラクション
 */
async function stopTimer(user: User, interaction?: RepliableInteraction): Promise<void> {
    const startInteraction = timers.get(user);
    if (!startInteraction) return;
    if (startInteraction.interaction instanceof InteractionResponse) startInteraction.interaction.delete();
    if (startInteraction.timeout) clearInterval(startInteraction.timeout);
    timers.delete(user);

    const startedAt = Math.floor(startInteraction?.interaction.createdAt.getTime() / 1000);
    const stoppedAt = Math.floor(new Date().getTime() / 1000);

    addHistory({
        user: getUserId(user),
        startedAt,
        stoppedAt,
        isSession: true,
    });

    await interaction?.reply({
        embeds: [
            {
                author: {
                    name: user.displayName,
                    icon_url: user.avatarURL() ?? undefined,
                },
                description: "業務を終了しました。",
                color: Colors.Green,
                fields: [
                    { name: "今週の累計業務時間", value: `${formatDuration(getWeeklyWorkingDuration(user))} (+ ${formatDuration(stoppedAt - startedAt)})` },
                ],
                timestamp: new Date().toISOString(),
            }
        ],
    });
}

/**
 * 業務履歴を追加します。
 * @param history 業務履歴
 */
function addHistory(history: History) {
    histories.push(history);
    const weekStartTime = getWeekStartTime();
    if (globalOptions?.dataPath) writeFile(globalOptions.dataPath, JSON.stringify(histories.filter(h => h.startedAt > weekStartTime / 1000 && h.stoppedAt > weekStartTime / 1000)));
}

/**
 * 1時間ごとに勤怠状況を管理できるタイマーボタンをサポートするサービスです。
 * @param client Discord.js クライアント
 */
export default async function WorkingTimerService(client: Client, options: WorkingTimerServiceOptions): Promise<void> {
    globalOptions = options;
    histories = JSON.parse((await readFile(options.dataPath ?? "").catch(() => "[]")).toString());

    client.on(Events.InteractionCreate, async interaction => {
        if (interaction.isChatInputCommand()) {
            if (interaction.commandName === "startw") {
                await startTimer(interaction.user, interaction);
            } else if (interaction.commandName === "getw") {
                await interaction?.reply({
                    ephemeral: true,
                    embeds: [{
                        author: {
                            name: interaction.user.displayName,
                            icon_url: interaction.user.avatarURL() ?? undefined,
                        },
                        description: `今週の累計業務時間は ${formatDuration(getWeeklyWorkingDuration(interaction.user))} です。`,
                        color: Colors.Aqua,
                    }],
                });
            } else if (interaction.commandName === "addw") {
                addHistory({
                    user: getUserId(interaction.user),
                    startedAt: new Date(new Date().getTime() - interaction.options.getInteger("duration")! * 1000).getTime() / 1000,
                    stoppedAt: new Date().getTime() / 1000,
                    isSession: false,
                });
                await interaction.reply({
                    ephemeral: true,
                    embeds: [{
                        author: {
                            name: interaction.user.displayName,
                            icon_url: interaction.user.avatarURL() ?? undefined,
                        },
                        description: `業務時間を ${formatDuration(interaction.options.getInteger("duration")!)} 加算しました。\n\n今週の累計業務時間は ${formatDuration(getWeeklyWorkingDuration(interaction.user))} です。`,
                        color: Colors.Aqua
                    }]
                });
            } else if (interaction.commandName === "subw") {
                addHistory({
                    user: getUserId(interaction.user),
                    startedAt: new Date().getTime() / 1000,
                    stoppedAt: new Date(new Date().getTime() - interaction.options.getInteger("duration")! * 1000).getTime() / 1000,
                    isSession: false,
                });
                await interaction.reply({
                    ephemeral: true,
                    embeds: [{
                        author: {
                            name: interaction.user.displayName,
                            icon_url: interaction.user.avatarURL() ?? undefined,
                        },
                        description: `業務時間から ${formatDuration(interaction.options.getInteger("duration")!)} を減算しました。\n\n今週の累計業務時間は ${formatDuration(getWeeklyWorkingDuration(interaction.user))} です。`,
                        color: Colors.Aqua
                    }]
                });
            }
        } else if (interaction.isButton()) {
            if (interaction.customId === "stopw") {
                await stopTimer(interaction.user, interaction);
            }
        }
    });
}
