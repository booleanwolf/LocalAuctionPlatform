const socket = io();

let players = [];
let teams = [];
let currentPlayer = null;
let currentBid = { teamId: null, amount: 0 };
let currentTierFilter = 'all';
let bidLogs = [];
let notificationQueue = [];
let isShowingNotification = false;

// Check authentication on load
async function checkAuth() {
    const token = localStorage.getItem('adminToken');
    
    if (!token) {
        window.location.href = '/admin-login.html';
        return false;
    }

    try {
        const response = await fetch('/api/admin/verify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ token })
        });

        const data = await response.json();

        if (!data.valid) {
            localStorage.removeItem('adminToken');
            window.location.href = '/admin-login.html';
            return false;
        }

        return true;
    } catch (error) {
        console.error('Auth check failed:', error);
        window.location.href = '/admin-login.html';
        return false;
    }
}

// DOM Elements
const playerList = document.getElementById('playerList');
const playerDisplay = document.getElementById('playerDisplay');
const timer = document.getElementById('timer');
const bidTeam = document.getElementById('bidTeam');
const bidAmount = document.getElementById('bidAmount');
const sellBtn = document.getElementById('sellBtn');
const resetBtn = document.getElementById('resetBtn');
const logoutBtn = document.getElementById('logoutBtn');
const toggleTimerBtn = document.getElementById('toggleTimerBtn');
const teamsList = document.getElementById('teamsList');
const bidLogsList = document.getElementById('bidLogsList');
const bidCount = document.getElementById('bidCount');

// Initialize
async function init() {
    const isAuthenticated = await checkAuth();
    if (!isAuthenticated) return;

    await loadPlayers();
    await loadTeams();
    renderPlayerList();
    renderTeamsList();
    setupEventListeners();
}

async function loadPlayers() {
    const response = await fetch('/api/players');
    players = await response.json();
}

async function loadTeams() {
    const response = await fetch('/api/teams');
    teams = await response.json();
}

function setupEventListeners() {
    // Tier filter buttons
    document.querySelectorAll('.tier-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tier-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTierFilter = btn.dataset.tier;
            renderPlayerList();
        });
    });

    // Sell button
    sellBtn.addEventListener('click', () => {
        if (currentPlayer && currentBid.teamId) {
            socket.emit('sell-player');
        }
    });

    // Reset button
    resetBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to reset the auction? This will reload all data.')) {
            socket.emit('reset-auction');
        }
    });

    // Logout button
    logoutBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to logout?')) {
            localStorage.removeItem('adminToken');
            window.location.href = '/admin-login.html';
        }
    });

    // Toggle timer button
    toggleTimerBtn.addEventListener('click', () => {
        socket.emit('toggle-timer');
    });
}

function renderPlayerList() {
    const filteredPlayers = currentTierFilter === 'all' 
        ? players 
        : players.filter(p => p.tier === currentTierFilter);

    playerList.innerHTML = filteredPlayers.map(player => {
        const isSold = teams.some(team => 
            team.players.some(p => p.id === player.id)
        );

        return `
            <div class="player-item ${isSold ? 'sold' : ''}" 
                 data-id="${player.id}"
                 onclick="${isSold ? '' : `selectPlayer(${player.id})`}">
                <span class="player-tier tier-${player.tier}">${player.tier}</span>
                <strong>${player.name || 'Not Provided'}</strong>
                ${isSold ? '<span style="color: #ff4655; font-weight: bold;"> - SOLD</span>' : ''}
                <div style="font-size: 0.85rem; color: #888; margin-top: 5px;">
                    IGN: ${player.ign || 'Not Provided'} • ${player.currentRank || 'N/A'}
                </div>
                <div style="font-size: 0.85rem; color: #ffd700; margin-top: 3px;">
                    Base: $${(player.basePrice || 0).toLocaleString()}
                </div>
            </div>
        `;
    }).join('');
}

function selectPlayer(playerId) {
    socket.emit('start-auction', playerId);
}

function renderPlayerDisplay(player) {
    if (!player) {
        playerDisplay.innerHTML = `
            <div class="no-player">
                <div class="placeholder-icon">🎮</div>
                <h2>No Player Selected</h2>
                <p>Select a player from the left panel to start auction</p>
            </div>
        `;
        return;
    }

    playerDisplay.innerHTML = `
        <div class="player-card">
            <div class="player-tier tier-${player.tier}" style="font-size: 1.5rem; display: inline-block; margin-bottom: 20px;">
                TIER ${player.tier}
            </div>
            <h2>${player.name || 'Not Provided'}</h2>
            <div style="font-size: 1.1rem; color: #888; margin-bottom: 10px;">
                IGN: ${player.ign || 'Not Provided'}
            </div>
            <div style="font-size: 1.3rem; color: #ffd700; font-weight: bold; margin-bottom: 20px;">
                Base Price: $${(player.basePrice || 0).toLocaleString()}
            </div>
            <div class="player-info">
                <div class="info-item">
                    <div class="info-label">Peak Rank</div>
                    <div class="info-value">${player.peakRank || 'Not Provided'}</div>
                </div>
                <div class="info-item">
                    <div class="info-label">Current Rank</div>
                    <div class="info-value">${player.currentRank || 'Not Provided'}</div>
                </div>
                <div class="info-item">
                    <div class="info-label">Tracker Score</div>
                    <div class="info-value">${player.trackerScore || 'Not Provided'}</div>
                </div>
                <div class="info-item">
                    <div class="info-label">Main Agents</div>
                    <div class="info-value" style="font-size: 1.1rem;">${player.main || 'Not Provided'}</div>
                </div>
              
                <div class="info-item">
                    <div class="info-label">HSC Batch</div>
                    <div class="info-value">${player.hscBatch || 'Not Provided'}</div>
                </div>
            </div>
        </div>
    `;
}

function renderTeamsList() {
    teamsList.innerHTML = teams.map(team => `
        <div class="team-card">
            <div class="team-header">
                <div class="team-name">${team.name}</div>
                <div class="team-money">$${team.currentMoney.toLocaleString()}</div>
            </div>
            <div style="font-size: 0.85rem; color: #888;">
                Captain: ${team.captain}
            </div>
            ${team.players.length > 0 ? `
                <div class="team-players">
                    <strong>Players (${team.players.length}):</strong>
                    ${team.players.map(p => `
                        <div class="team-player">
                            <span class="player-name">${p.name || p.ign || 'Not Provided'}</span>
                            <span class="bought-for">$${p.boughtFor.toLocaleString()}</span>
                        </div>
                    `).join('')}
                </div>
            ` : '<div style="color: #666; margin-top: 10px; font-size: 0.9rem;">No players yet</div>'}
        </div>
    `).join('');
}

function renderBidLogs() {
    // Update bid count
    const count = bidLogs.length;
    bidCount.textContent = `${count} Bid${count !== 1 ? 's' : ''}`;
    
    if (bidLogs.length === 0) {
        bidLogsList.innerHTML = '<div style="color: #666; text-align: center; padding: 40px;">No bids yet</div>';
        return;
    }

    bidLogsList.innerHTML = bidLogs.slice().reverse().map(log => `
        <div class="bid-log-item">
            <div class="bid-log-time">${log.time}</div>
            <div class="bid-log-team">${log.teamName}</div>
            <div>
                <span class="bid-log-amount">$${log.totalBid.toLocaleString()}</span>
                <span class="bid-log-increment">+$${log.increment.toLocaleString()}</span>
            </div>
        </div>
    `).join('');
}

function addBidLog(teamName, increment, totalBid) {
    const now = new Date();
    const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    bidLogs.push({
        time,
        teamName,
        increment,
        totalBid,
        timestamp: now.getTime()
    });

    renderBidLogs();
}

function updateBidDisplay() {
    if (currentBid.teamId) {
        bidTeam.textContent = currentBid.teamName;
        bidAmount.textContent = `$${currentBid.amount.toLocaleString()}`;
        sellBtn.disabled = false;
    } else {
        bidTeam.textContent = 'No Bids Yet';
        bidAmount.textContent = '$0';
        sellBtn.disabled = true;
    }
}

function showBidNotification(teamName, increment) {
    notificationQueue.push({ teamName, increment });
    
    if (!isShowingNotification) {
        displayNextNotification();
    }
}

function displayNextNotification() {
    if (notificationQueue.length === 0) {
        isShowingNotification = false;
        return;
    }

    isShowingNotification = true;
    const notification = notificationQueue.shift();
    
    // Create a new notification element
    const notifElement = document.createElement('div');
    notifElement.className = 'bid-notification-overlay show';
    notifElement.innerHTML = `
        <div class="bid-notification-content">
            <div>${notification.teamName} bid +$${notification.increment.toLocaleString()}</div>
        </div>
    `;
    
    document.body.appendChild(notifElement);
    
    // If there's another notification waiting, slide this one up after 0.5s
    if (notificationQueue.length > 0) {
        setTimeout(() => {
            notifElement.classList.add('slide-up');
            setTimeout(() => {
                notifElement.remove();
            }, 500);
        }, 500);
        
        // Start showing the next notification
        setTimeout(() => {
            displayNextNotification();
        }, 500);
    } else {
        // No more notifications, fade out after 1s
        setTimeout(() => {
            notifElement.classList.add('fade-out');
            setTimeout(() => {
                notifElement.remove();
                displayNextNotification(); // Check if any new ones came in
            }, 500);
        }, 1000);
    }
}

// Socket event listeners
socket.on('init-data', (data) => {
    teams = data.teams;
    currentPlayer = data.currentPlayer;
    currentBid = data.currentBid;
    
    renderPlayerDisplay(currentPlayer);
    renderTeamsList();
    renderBidLogs();
    updateBidDisplay();
    
    if (data.currentPlayer) {
        timer.textContent = data.timeRemaining;
    }
});

socket.on('auction-started', (data) => {
    currentPlayer = data.player;
    currentBid = data.currentBid;
    timer.textContent = data.timeRemaining;
    
    // Clear bid logs for new auction
    bidLogs = [];
    renderBidLogs();
    
    renderPlayerDisplay(currentPlayer);
    updateBidDisplay();
    sellBtn.disabled = false;
});

socket.on('bid-update', (bid) => {
    currentBid = bid;
    updateBidDisplay();
});

socket.on('bid-notification', (data) => {
    showBidNotification(data.teamName, data.increment);
    addBidLog(data.teamName, data.increment, data.totalBid);
});

socket.on('timer-update', (time) => {
    timer.textContent = time;
    
    // Change color when time is low
    if (time <= 5) {
        timer.parentElement.style.background = 'linear-gradient(135deg, #dc3545 0%, #ff6b7a 100%)';
    } else if (time <= 10) {
        timer.parentElement.style.background = 'linear-gradient(135deg, #ff9800 0%, #ffa726 100%)';
    } else {
        timer.parentElement.style.background = 'linear-gradient(135deg, #ff4655 0%, #ff6b7a 100%)';
    }
});

socket.on('timer-paused', (isPaused) => {
    if (isPaused) {
        toggleTimerBtn.textContent = '▶️ RESUME TIMER';
        toggleTimerBtn.classList.add('paused');
        timer.parentElement.style.background = 'linear-gradient(135deg, #6c757d 0%, #8d9399 100%)';
    } else {
        toggleTimerBtn.textContent = '⏸️ PAUSE TIMER';
        toggleTimerBtn.classList.remove('paused');
    }
});

socket.on('timer-expired', () => {
    alert('Time expired! Sell to highest bidder or restart auction.');
});

socket.on('player-sold', (data) => {
    alert(`${data.player.name || data.player.ign} sold to ${data.team.name} for $${data.amount.toLocaleString()}!`);
    
    // Update teams data
    teams = teams.map(t => {
        if (t.id === data.team.id) {
            return data.team;
        }
        return t;
    });
    
    // Reset display
    currentPlayer = null;
    currentBid = { teamId: null, amount: 0 };
    timer.textContent = '30';
    
    renderPlayerDisplay(null);
    renderPlayerList();
    renderTeamsList();
    updateBidDisplay();
});

socket.on('auction-reset', (data) => {
    teams = data.teams;
    currentPlayer = null;
    currentBid = { teamId: null, amount: 0 };
    timer.textContent = '30';
    
    bidLogs = [];
    
    loadPlayers().then(() => {
        renderPlayerList();
        renderPlayerDisplay(null);
        renderTeamsList();
        renderBidLogs();
        updateBidDisplay();
    });
    
    alert('Auction has been reset!');
});

socket.on('error', (data) => {
    alert(data.message);
});

// Initialize on load
init();