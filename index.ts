import { Client, GatewayIntentBits, Partials, Routes } from "discord.js";

import StatusTraceService from "./services/StatusTraceService.js";
import ForwardService from "./services/ForwardService.js";
import LogService from "./services/LogService.js";
import InviteService from "./services/InviteService.js";
import WorkingTimerService, { WorkingTimerServiceCommands } from "./services/WorkingTimerService.js";

const CLIENT_ID = "YOUR_CLIENT";
const TOKEN = "YOUR_BOT_TOKEN_HERE";

const CHANNEL_ID_LOG = "LOG_CHANNEL_ID";
const CHANNEL_ID_MENTION_PROXY = "MENTION_PROXY_CHANNEL_ID";
const CHANNEL_ID_DM_PROXY = "DM_PROXY_CHANNEL_ID";
const USER_ID_OWNER = "OWNER_USER_ID";

const WORKING_TIMER_DATA_PATH = "mirrei-agent.working-timer.json";

const client = new Client({
    intents: [
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageTyping,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.DirectMessageTyping,
        GatewayIntentBits.DirectMessageReactions,
    ],
    partials: [
        Partials.Channel,
        Partials.Message,
        Partials.Reaction,
    ]
});
client.once("ready", client => console.log(`Logged in as ${client.user.username}`));
await client.login(TOKEN);
client.rest.put(Routes.applicationCommands(CLIENT_ID), { body: [...WorkingTimerServiceCommands] });

LogService(client, CHANNEL_ID_LOG);
StatusTraceService(client, USER_ID_OWNER);
InviteService(client, CHANNEL_ID_MENTION_PROXY);
ForwardService(client, {
    channel: {
        dm: CHANNEL_ID_DM_PROXY,
        server: CHANNEL_ID_MENTION_PROXY
    },
    forwardFrom: [],
    forwardTo: [],
    ignores: [],
    notices: []
});
WorkingTimerService(client, {
    aliases: {},
    dataPath: WORKING_TIMER_DATA_PATH,
    alertSeconds: 60 * 60 * 10
});

// TODO: Role-syncing service

