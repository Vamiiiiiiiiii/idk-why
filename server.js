const express = require('express');
const axios = require('axios'); // For Roblox API requests
require('dotenv').config();
const { client } = require('./index.js'); // Import your Discord client

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3001;

// OAuth callback endpoint
app.get('/callback', async (req, res) => {
    const { code, state } = req.query; // code = Roblox code, state = Discord ID
    if (!code || !state) return res.status(400).send('Missing code or state');

    const discordId = state;

    try {
        // Step 1: Exchange code for access token
        const tokenResponse = await axios.post('https://apis.roblox.com/oauth/v1/token', new URLSearchParams({
            client_id: process.env.ROBLOX_CLIENT_ID,
            client_secret: process.env.ROBLOX_CLIENT_SECRET,
            code,
            grant_type: 'authorization_code',
            redirect_uri: process.env.ROBLOX_REDIRECT_URI
        }), { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

        const accessToken = tokenResponse.data.access_token;

        // Step 2: Get the user’s profile
        const profileResponse = await axios.get('https://apis.roblox.com/oauth/v1/userinfo', {
            headers: { 'Authorization': `Bearer ${accessToken}` }
        });

        const robloxId = profileResponse.data.sub; // Roblox user ID

        // Step 3: Check group rank
        const guildsData = JSON.parse(fs.readFileSync('./commands/rankBinds.json', 'utf8'));
        const guild = client.guilds.cache.get(process.env.GUILD_ID); // Adjust for multi-guild later

        if (!guild) return res.status(404).send('Discord guild not found');

        const guildRanks = guildsData.guilds[guild.id];
        if (!guildRanks) return res.status(404).send('No rank binds for this guild');

        // Roblox API: get user's rank in group
        const rankResponse = await axios.get(`https://groups.roblox.com/v1/users/${robloxId}/groups/roles`);
        const groupInfo = rankResponse.data.data.find(g => g.group.id == guildRanks.groupId);

        if (!groupInfo) return res.send('You are not in the required Roblox group.');

        const rank = groupInfo.role.rank;

        // Find matching rank bind
        const bind = guildRanks.ranks[rank];
        if (!bind) return res.send('No Discord role assigned for your Roblox rank.');

        // Assign role + nickname
        const member = await guild.members.fetch(discordId);
        await member.roles.add(bind.roleId);
        await member.setNickname(`${bind.tag} ${member.user.username}`);

        res.send('✅ Verification complete! You can now return to Discord.');
    } catch (err) {
        console.error(err);
        res.status(500).send('An error occurred during verification.');
    }
});

app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
