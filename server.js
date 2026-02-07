const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIO(server);

const PORT = process.env.PORT || 3000;

// Admin password - CHANGE THIS!
const ADMIN_PASSWORD = 'tamim123';

// Simple token storage (in production, use proper JWT and database)
const adminTokens = new Set();

// Generate simple token
function generateToken() {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Serve static files
app.use(express.static('public'));
app.use(express.json());

// Load data
let players = [];
let teams = [];
let currentPlayer = null;
let currentBid = { teamId: null, amount: 0 };
let lastBiddingTeamId = null; // Track last team that placed a bid
let timerInterval = null;
let timeRemaining = 30;
let timerPaused = false;

function loadData() {
  const playersData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/player_info.json'), 'utf8'));
  const teamsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/team_info.json'), 'utf8'));
  
  players = playersData.players;
  teams = teamsData.teams;
}

function saveTeamData() {
  const data = { teams };
  fs.writeFileSync(
    path.join(__dirname, 'data/team_info.json'),
    JSON.stringify(data, null, 2)
  );
}

loadData();

// Admin login endpoint
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  
  if (password === ADMIN_PASSWORD) {
    const token = generateToken();
    adminTokens.add(token);
    res.json({ success: true, token });
  } else {
    res.json({ success: false, message: 'Invalid password' });
  }
});

// Verify admin token endpoint
app.post('/api/admin/verify', (req, res) => {
  const { token } = req.body;
  
  if (adminTokens.has(token)) {
    res.json({ valid: true });
  } else {
    res.json({ valid: false });
  }
});

// API Routes
app.get('/api/players', (req, res) => {
  res.json(players);
});

app.get('/api/teams', (req, res) => {
  res.json(teams);
});

app.get('/api/current-auction', (req, res) => {
  res.json({
    player: currentPlayer,
    currentBid,
    timeRemaining
  });
});

// Socket.IO connection
io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);

  // Send initial data
  socket.emit('init-data', {
    teams,
    currentPlayer,
    currentBid,
    timeRemaining
  });

  // Admin starts auction for a player
  socket.on('start-auction', (playerId) => {
    const player = players.find(p => p.id === playerId);
    if (!player) return;

    // Check if player already sold
    const alreadySold = teams.some(team => 
      team.players.some(p => p.id === playerId)
    );

    if (alreadySold) {
      socket.emit('error', { message: 'Player already sold!' });
      return;
    }

    currentPlayer = player;
    currentBid = { 
      teamId: null, 
      teamName: null, 
      amount: player.basePrice || 0 
    };
    lastBiddingTeamId = null; // Reset last bidding team
    timeRemaining = 30;
    timerPaused = false; // Reset paused state

    // Clear existing timer
    if (timerInterval) {
      clearInterval(timerInterval);
    }

    // Start timer
    timerInterval = setInterval(() => {
      if (!timerPaused) {
        timeRemaining--;
        io.emit('timer-update', timeRemaining);

        if (timeRemaining <= 0) {
          clearInterval(timerInterval);
          io.emit('timer-expired');
        }
      }
    }, 1000);

    io.emit('auction-started', {
      player: currentPlayer,
      currentBid,
      timeRemaining
    });
  });

  // Team places a bid
  socket.on('place-bid', ({ teamId, amount }) => {
    if (!currentPlayer) {
      socket.emit('error', { message: 'No active auction!' });
      return;
    }

    const team = teams.find(t => t.id === teamId);
    if (!team) {
      socket.emit('error', { message: 'Team not found!' });
      return;
    }

    // Check if this team was the last to bid
    if (lastBiddingTeamId === teamId) {
      socket.emit('error', { message: 'Cannot bid consecutively! Wait for another team to bid.' });
      return;
    }

    const totalBid = currentBid.amount + amount;

    // Check if team has enough money
    if (team.currentMoney < totalBid) {
      socket.emit('error', { message: 'Insufficient funds!' });
      return;
    }

    // Check if bid is higher than current bid
    if (totalBid <= currentBid.amount) {
      socket.emit('error', { message: 'Bid must be higher than current bid!' });
      return;
    }

    currentBid = {
      teamId: team.id,
      teamName: team.name,
      amount: totalBid
    };

    // Update last bidding team
    lastBiddingTeamId = teamId;

    // Reset timer to 30 seconds on every bid
    timeRemaining = 30;
    io.emit('timer-update', timeRemaining);

    io.emit('bid-update', currentBid);
    
    // Send bid notification with increment
    io.emit('bid-notification', {
      teamName: team.name,
      increment: amount,
      totalBid: totalBid
    });
  });

  // Admin sells player
  socket.on('sell-player', () => {
    if (!currentPlayer) {
      socket.emit('error', { message: 'No player in auction!' });
      return;
    }

    // If no bids, sell at base price to any team with enough money
    if (!currentBid.teamId) {
      socket.emit('error', { message: 'No bids placed! Player must have at least one bid.' });
      return;
    }

    const team = teams.find(t => t.id === currentBid.teamId);
    if (!team) return;

    // Add player to team
    team.players.push({
      ...currentPlayer,
      boughtFor: currentBid.amount
    });

    // Deduct money from team
    team.currentMoney -= currentBid.amount;

    // Save team data
    saveTeamData();

    // Clear timer
    if (timerInterval) {
      clearInterval(timerInterval);
    }

    io.emit('player-sold', {
      player: currentPlayer,
      team: team,
      amount: currentBid.amount
    });

    // Reset auction state
    currentPlayer = null;
    currentBid = { teamId: null, amount: 0 };
    lastBiddingTeamId = null;
    timeRemaining = 30;
    timerPaused = false;
  });

  // Pause/Resume timer
  socket.on('toggle-timer', () => {
    if (!currentPlayer) return;
    
    timerPaused = !timerPaused;
    io.emit('timer-paused', timerPaused);
  });

  // Reset auction
  socket.on('reset-auction', () => {
    loadData();
    currentPlayer = null;
    currentBid = { teamId: null, amount: 0 };
    lastBiddingTeamId = null;
    timeRemaining = 30;
    timerPaused = false;

    if (timerInterval) {
      clearInterval(timerInterval);
    }

    io.emit('auction-reset', { teams });
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`For ngrok: ngrok http ${PORT}`);
});