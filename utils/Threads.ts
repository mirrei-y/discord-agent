import { Client, Events, NewsChannel, TextChannel, ThreadChannel } from "discord.js";

type ThreadCreatableChannel = TextChannel | NewsChannel;

/** 一つのチャンネル（親チャンネル）と、そこに紐づくスレッドを表現するクラス */
export class Threads {

    /** チャンネル ID */
    public channelId: string;

    private client: Client;
    private _ready: Promise<void>;

    /** 親チャンネル */
    public channel?: ThreadCreatableChannel;
    /** スレッドリスト */
    public threads: ThreadChannel[];

    public constructor(client: Client, channelId: string | ThreadCreatableChannel) {
        this.client = client;
        if (typeof channelId === "string") {
            this.channelId = channelId;
        } else {
            this.channel = channelId;
            this.channelId = channelId.id;
        }

        this.threads = [];

        this._ready = this._fetch();

        client.on(Events.ThreadDelete, async deletedThread => {
            this.threads = this.threads.filter(thread => thread.id !== deletedThread.id);
        });
    }

    /** チャンネルのスレッド情報を取得します。 */
    public async fetch(force?: boolean): Promise<void> {
        if (force) this._ready = this._fetch();
        return await this._ready;
    }
    private async _fetch(): Promise<void> {
        const channel = await this.client.channels.fetch(this.channelId);
        if (!channel)
            throw new Error(`チャンネルが見つかりませんでした (ID: ${this.channelId})`)
        if (!(channel.isTextBased() && !channel.isDMBased() && !channel.isVoiceBased() && !channel.isThread()))
            throw new Error(`指定されたチャンネル (ID: ${channel.id}) はスレッドを指定できないチャンネルです`);

        this.channel = channel;
        this.threads = (await Promise.all([
            channel.threads.fetchArchived({ fetchAll: true }),
            channel.threads.fetch()
        ])).map(t => Array.from(t.threads.values())).flat();
    }

    /**
     * 指定されたデータが設定されているスレッドがあるかどうかを確認します。
     * @param data データ
     */
    public hasThread(data: string): boolean {
        return this.threads.some(t => t.name.endsWith(` (${data})`))
    }

    /**
     * 指定されたデータが設定されているスレッドを取得します。
     * @param data データ
     */
    public async getThread(data: string): Promise<ThreadChannel | null> {
        await this.fetch();

        return this.threads.find(t => t.name.endsWith(` (${data})`)) ?? null;
    }

    /**
     * 指定されたデータが設定されているスレッドを取得します。
     * 存在しなければ、新しく作成します。
     * @param data データ
     * @param newName 新規作成する場合に設定される名前
     */
    public async useThread(data: string, newName: string): Promise<ThreadChannel> {
        const thread = await this.getThread(data);
        if (thread) return thread;

        const newThread = await this.channel!.threads.create({ name: `${newName} (${data})` });
        this.threads.push(newThread);
        return newThread;
    }

}
