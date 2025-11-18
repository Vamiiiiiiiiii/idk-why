require("dotenv").config();
const { Client, GatewayIntentBits, Collection, Events, EmbedBuilder, ActivityType } = require("discord.js");
const fs = require("node:fs");
const path = require("path");
const express = require("express");
const app = express();
app.use(express.json());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

// Auto-status variables
client.autoStatusEnabled = false;
client.autoStatusPaused = false;
let currentIndex = 0;

// Example status rotation array
const statuses = [
    { text: "Playing British Army.", type: ActivityType.Playing, status: "online" },
    { text: "Watching over the academy.", type: ActivityType.Watching, status: "idle" },
    { text: "Listening to orders.", type: ActivityType.Listening, status: "dnd" }
];

// Load commands
client.commands = new Collection();
const commandsPath = path.join(__dirname, "commands");
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith(".js"));
for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    const command = require(filePath);
    client.commands.set(command.data.name, command);
}

// Load rankBinds JSON
const rankBindsPath = path.join(__dirname, "rankBinds.json");
let rankBinds = {};
if (fs.existsSync(rankBindsPath)) {
    rankBinds = JSON.parse(fs.readFileSync(rankBindsPath, "utf8"));
}

// Helper to save rankBinds
function saveRankBinds() {
    fs.writeFileSync(rankBindsPath, JSON.stringify(rankBinds, null, 4));
}

// Helper: apply role & nickname
async function applyRankBind(guildId, discordId, robloxRank, username) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) return;

    const member = await guild.members.fetch(discordId).catch(() => null);
    if (!member) return;

    const guildBinds = rankBinds.guilds?.[guildId];
    if (!guildBinds || !guildBinds.ranks[robloxRank]) return;

    const { roleId, tag } = guildBinds.ranks[robloxRank];
    const role = guild.roles.cache.get(roleId);
    if (role) await member.roles.add(role).catch(console.error);

    if (tag) {
        const newNickname = `[${tag}] ${username}`;
        await member.setNickname(newNickname).catch(console.error);
    }
}

// When client is ready
client.once(Events.ClientReady, async () => {
    console.log(`Logged in as ${client.user.tag}`);

    // Register commands globally
    for (const command of client.commands.values()) {
        await client.application.commands.create(command.data);
    }
});

// Handle interactions
client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isCommand()) return;
    const command = client.commands.get(interaction.commandName);
    if (!command) return;

    try {
        await command.execute(interaction);
    } catch (error) {
        console.error(error);
        await interaction.reply({ 
            content: "There was an error executing this command", 
            ephemeral: true 
        });
    }
});

// Auto-status rotation
setInterval(async () => {
    if (!client.autoStatusEnabled) return;
    if (client.autoStatusPaused) return;

    const s = statuses[currentIndex];

    try {
        await client.user.setPresence({
            activities: [{ name: s.text, type: s.type }],
            status: s.status
        });

        const logChannelId = process.env.LOG_CHANNEL_ID;
        const logChannel = client.channels.cache.get(logChannelId);
        if (logChannel) {
            const activityTypeNames = {
                0: "Playing",
                1: "Streaming",
                2: "Listening",
                3: "Watching",
                5: "Competing"
            };

            const embed = new EmbedBuilder()
                .setTitle("Auto Status Updated")
                .setColor(0x00FF00)
                .addFields(
                    { name: "Status", value: s.status },
                    { name: "Activity", value: s.text },
                    { name: "Activity Type", value: activityTypeNames[s.type] || "Unknown" }
                )
                .setTimestamp();

            logChannel.send({ embeds: [embed] }).catch(() => {});
        }

        currentIndex = (currentIndex + 1) % statuses.length;
    } catch (err) {
        console.error("Failed to update auto status:", err);
    }
}, 30 * 1000);

// Express endpoint for verification
app.post('/assign-role', async (req, res) => {
    const { discordId, robloxId, guildId, username, rank } = req.body;
    if (!discordId || !robloxId || !guildId || !rank || !username) 
        return res.status(400).json({ error: "Missing data" });

    try {
        await applyRankBind(guildId, discordId, rank, username);
        res.json({ message: `Role and nickname applied for ${username}` });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to assign role" });
    }
});

const PORT = process.env.BOT_PORT || 3001;
app.listen(PORT, () => console.log(`Bot server listening on port ${PORT}`));

client.login(process.env.TOKEN);

module.exports.client = client;
module.exports.rankBinds = rankBinds;
module.exports.saveRankBinds = saveRankBinds;
module.exports.applyRankBind = applyRankBind;
