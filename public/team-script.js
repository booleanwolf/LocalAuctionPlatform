const socket = io();

let selectedTeam = null;
let currentPlayer = null;
let currentBid = { teamId: null, teamName: null, amount: 0 };
let teams = [];

// DOM Elements
const teamSelection = document.getElementById('teamSelection');
const mainInterface = document.getElementById('mainInterface');
const teamButtons = document.getElementById('teamButtons');
const selectedTeamName = document.getElementById('selectedTeamName');
const selectedCaptainName = document.getElementById('selectedCaptainName');
const teamMoney = document.getElementById('teamMoney');
const timer = document.getElementById('timer');
const currentPlayerDisplay = document.getElementById('currentPlayerDisplay');
const highestBidTeam = document.getElementById('highestBidTeam');
const highestBidAmount = document.getElementById('highestBidAmount');
const currentBidPreview = document.getElementById('currentBidPreview');
const newBidPreview = document.getElementById('newBidPreview');
const teamRoster = document.getElementById('teamRoster');
const customBidInput = document.getElementById('customBid');
const playerDropdown = document.getElementById('playerDropdown');
const dropdownPlayerInfo = document.getElementById('dropdownPlayerInfo');

let allPlayers = [];

// Load teams and render selection
async function init() {
    const response = await fetch('/api/teams');
    teams = await response.json();
    
    // Load all players for dropdown
    const playersResponse = await fetch('/api/players');
    allPlayers = await playersResponse.json();
    
    renderTeamSelection();
}

function renderTeamSelection() {
    teamButtons.innerHTML = teams.map(team => `
        <button class="team-select-btn" onclick="selectTeam(${team.id})">
            <div>${team.name}</div>
            <span class="team-captain">Captain: ${team.captain}</span>
        </button>
    `).join('');
}

function selectTeam(teamId) {
    selectedTeam = teams.find(t => t.id === teamId);
    if (!selectedTeam) return;

    // Hide selection, show main interface
    teamSelection.style.display = 'none';
    mainInterface.style.display = 'block';

    // Update team info display
    selectedTeamName.textContent = selectedTeam.name;
    selectedCaptainName.textContent = `Captain: ${selectedTeam.captain}`;
    updateTeamMoney();
    renderTeamRoster();
    renderPlayerDropdown();

    // Join team room via socket
    socket.emit('team-joined', { teamId: selectedTeam.id });
}

function renderPlayerDropdown() {
    // Get sold player IDs
    const soldPlayerIds = teams.flatMap(team => 
        team.players.map(p => p.id)
    );

    // Populate dropdown
    playerDropdown.innerHTML = '<option value="">Select to view player details...</option>';
    
    allPlayers.forEach(player => {
        const isSold = soldPlayerIds.includes(player.id);
        const option = document.createElement('option');
        option.value = player.id;
        const displayName = player.name || 'Not Provided';
        const displayIGN = player.ign || 'No IGN';
        option.textContent = `${player.tier} - ${displayName} (${displayIGN}) ${isSold ? '(SOLD)' : '(Available)'}`;
        option.dataset.sold = isSold;
        playerDropdown.appendChild(option);
    });

    // Add change event listener
    playerDropdown.addEventListener('change', (e) => {
        const playerId = parseInt(e.target.value);
        if (!playerId) {
            dropdownPlayerInfo.classList.remove('show');
            return;
        }

        const player = allPlayers.find(p => p.id === playerId);
        if (!player) return;

        const isSold = teams.some(team => 
            team.players.some(p => p.id === playerId)
        );

        let soldToTeam = null;
        if (isSold) {
            for (const team of teams) {
                const soldPlayer = team.players.find(p => p.id === playerId);
                if (soldPlayer) {
                    soldToTeam = { name: team.name, price: soldPlayer.boughtFor };
                    break;
                }
            }
        }

        dropdownPlayerInfo.innerHTML = `
            <div>
                <span class="player-tier tier-${player.tier}">TIER ${player.tier}</span>
                <span class="player-status ${isSold ? 'sold' : 'available'}">
                    ${isSold ? 'SOLD' : 'AVAILABLE'}
                </span>
            </div>
            <div class="player-name">${player.name || 'Not Provided'}</div>
            <div style="color: #888; margin-bottom: 5px; font-size: 0.9rem;">IGN: ${player.ign || 'Not Provided'}</div>
            <div style="color: #888; margin-bottom: 10px; font-size: 0.9rem;">${player.main || 'Not Provided'}</div>
            ${isSold && soldToTeam ? `
                <div style="background: rgba(220, 53, 69, 0.2); padding: 10px; border-radius: 5px; margin-bottom: 10px;">
                    <strong>Sold to ${soldToTeam.name}</strong> for <span style="color: #ffd700;">$${soldToTeam.price.toLocaleString()}</span>
                </div>
            ` : `
                <div style="color: #ffd700; font-weight: bold; margin-bottom: 10px;">
                    Base Price: $${(player.basePrice || 0).toLocaleString()}
                </div>
            `}
            <div class="dropdown-player-details">
                <div class="dropdown-detail-item">
                    <div class="dropdown-detail-label">Peak Rank</div>
                    <div class="dropdown-detail-value">${player.peakRank || 'Not Provided'}</div>
                </div>
                <div class="dropdown-detail-item">
                    <div class="dropdown-detail-label">Current Rank</div>
                    <div class="dropdown-detail-value">${player.currentRank || 'Not Provided'}</div>
                </div>
                <div class="dropdown-detail-item">
                    <div class="dropdown-detail-label">Tracker Score</div>
                    <div class="dropdown-detail-value">${player.trackerScore || 'Not Provided'}</div>
                </div>
                <div class="dropdown-detail-item">
                    <div class="dropdown-detail-label">HSC Batch</div>
                    <div class="dropdown-detail-value">${player.hscBatch || 'Not Provided'}</div>
                </div>
                <div class="dropdown-detail-item">
                    <div class="dropdown-detail-label">Phone</div>
                    <div class="dropdown-detail-value" style="font-size: 0.85rem;">${player.phone || 'Not Provided'}</div>
                </div>
                <div class="dropdown-detail-item">
                    <div class="dropdown-detail-label">Email</div>
                    <div class="dropdown-detail-value" style="font-size: 0.75rem;">${player.email || 'Not Provided'}</div>
                </div>
            </div>
        `;

        dropdownPlayerInfo.classList.add('show');
    });
}

function updateTeamMoney() {
    if (selectedTeam) {
        teamMoney.textContent = `$${selectedTeam.currentMoney.toLocaleString()}`;
    }
}

function renderCurrentPlayer(player) {
    if (!player) {
        currentPlayerDisplay.innerHTML = `
            <div class="no-player">
                <div class="placeholder-icon">⏳</div>
                <p>Waiting for auction to start...</p>
            </div>
        `;
        return;
    }

    currentPlayerDisplay.innerHTML = `
        <div class="player-card">
            <div class="player-tier tier-${player.tier}">TIER ${player.tier}</div>
            <h3>${player.name || 'Not Provided'}</h3>
            <div style="color: #888; margin-bottom: 5px; font-size: 0.95rem;">IGN: ${player.ign || 'Not Provided'}</div>
            <div style="color: #888; margin-bottom: 10px; font-size: 0.9rem;">${player.main || 'Not Provided'}</div>
            <div style="font-size: 1.2rem; color: #ffd700; font-weight: bold; margin-bottom: 15px;">
                Base Price: $${(player.basePrice || 0).toLocaleString()}
            </div>
            <div class="player-details">
                <div class="detail-item">
                    <div class="detail-label">Peak Rank</div>
                    <div class="detail-value">${player.peakRank || 'Not Provided'}</div>
                </div>
                <div class="detail-item">
                    <div class="detail-label">Current Rank</div>
                    <div class="detail-value">${player.currentRank || 'Not Provided'}</div>
                </div>
                <div class="detail-item">
                    <div class="detail-label">Tracker Score</div>
                    <div class="detail-value">${player.trackerScore || 'Not Provided'}</div>
                </div>
                <div class="detail-item">
                    <div class="detail-label">HSC Batch</div>
                    <div class="detail-value">${player.hscBatch || 'Not Provided'}</div>
                </div>
            </div>
        </div>
    `;
}

function updateBidDisplay() {
    if (currentBid.teamId) {
        highestBidTeam.textContent = currentBid.teamName;
        highestBidAmount.textContent = `$${currentBid.amount.toLocaleString()}`;
    } else {
        highestBidTeam.textContent = 'No bids yet';
        highestBidAmount.textContent = '$0';
    }
    
    currentBidPreview.textContent = `$${currentBid.amount.toLocaleString()}`;
    updateNewBidPreview(0);
}

function updateNewBidPreview(increment) {
    const newAmount = currentBid.amount + increment;
    newBidPreview.textContent = `$${newAmount.toLocaleString()}`;
    
    // Change color based on affordability
    if (selectedTeam && newAmount > selectedTeam.currentMoney) {
        newBidPreview.style.color = '#ff4655';
    } else {
        newBidPreview.style.color = '#4caf50';
    }
}

function placeBid(amount) {
    if (!selectedTeam || !currentPlayer) {
        alert('No active auction!');
        return;
    }

    const newBidAmount = currentBid.amount + amount;
    
    if (newBidAmount > selectedTeam.currentMoney) {
        alert('Insufficient funds!');
        return;
    }

    if (newBidAmount <= currentBid.amount) {
        alert('Bid must be higher than current bid!');
        return;
    }

    socket.emit('place-bid', {
        teamId: selectedTeam.id,
        amount: amount
    });
}

function placeCustomBid() {
    const amount = parseInt(customBidInput.value);
    
    if (!amount || amount < 10) {
        alert('Please enter a valid amount (minimum $10)');
        return;
    }

    placeBid(amount);
    customBidInput.value = '';
}

function renderTeamRoster() {
    if (!selectedTeam || selectedTeam.players.length === 0) {
        teamRoster.innerHTML = `
            <div class="empty-roster">
                <p>No players yet</p>
            </div>
        `;
        return;
    }

    teamRoster.innerHTML = selectedTeam.players.map(player => `
        <div class="roster-player">
            <div class="roster-player-name">${player.name || player.ign || 'Not Provided'}</div>
            <div class="roster-player-info">
                <span>${player.main || player.currentRank || 'N/A'}</span>
                <span class="roster-player-price">$${player.boughtFor.toLocaleString()}</span>
            </div>
        </div>
    `).join('');
}

// Socket event listeners
socket.on('init-data', (data) => {
    teams = data.teams;
    currentPlayer = data.currentPlayer;
    currentBid = data.currentBid;
    
    // Update selected team data if already selected
    if (selectedTeam) {
        selectedTeam = teams.find(t => t.id === selectedTeam.id);
        updateTeamMoney();
        renderTeamRoster();
    }
    
    renderCurrentPlayer(currentPlayer);
    updateBidDisplay();
    
    if (data.currentPlayer) {
        timer.textContent = data.timeRemaining;
    }
});

socket.on('auction-started', (data) => {
    currentPlayer = data.player;
    currentBid = data.currentBid;
    timer.textContent = data.timeRemaining;
    
    renderCurrentPlayer(currentPlayer);
    updateBidDisplay();
});

socket.on('bid-update', (bid) => {
    currentBid = bid;
    updateBidDisplay();
    
    // Show notification if this team won the bid
    if (selectedTeam && bid.teamId === selectedTeam.id) {
        showNotification('You are the highest bidder!', 'success');
    } else if (selectedTeam && currentBid.teamId !== selectedTeam.id && currentBid.teamId !== null) {
        showNotification(`${bid.teamName} is now the highest bidder at $${bid.amount.toLocaleString()}`, 'info');
    }
});

socket.on('timer-update', (time) => {
    timer.textContent = time;
    
    // Change timer color based on time remaining
    const timerDisplay = timer.parentElement;
    if (time <= 5) {
        timerDisplay.style.background = 'linear-gradient(135deg, #dc3545 0%, #ff6b7a 100%)';
    } else if (time <= 10) {
        timerDisplay.style.background = 'linear-gradient(135deg, #ff9800 0%, #ffa726 100%)';
    } else {
        timerDisplay.style.background = 'linear-gradient(135deg, #ff4655 0%, #ff6b7a 100%)';
    }
});

socket.on('timer-paused', (isPaused) => {
    const timerDisplay = timer.parentElement;
    if (isPaused) {
        timerDisplay.style.background = 'linear-gradient(135deg, #6c757d 0%, #8d9399 100%)';
        timer.parentElement.querySelector('.timer-label').textContent = 'TIMER PAUSED';
    } else {
        timer.parentElement.querySelector('.timer-label').textContent = 'TIME REMAINING';
    }
});

socket.on('timer-expired', () => {
    showNotification('Time expired! Waiting for admin to sell...', 'warning');
});

socket.on('player-sold', (data) => {
    // Update teams data
    teams = teams.map(t => {
        if (t.id === data.team.id) {
            return data.team;
        }
        return t;
    });
    
    // Update selected team if it won
    if (selectedTeam && selectedTeam.id === data.team.id) {
        selectedTeam = data.team;
        updateTeamMoney();
        renderTeamRoster();
        showNotification(`Congratulations! You won ${data.player.ign} for $${data.amount.toLocaleString()}!`, 'success');
    } else {
        showNotification(`${data.player.ign} sold to ${data.team.name} for $${data.amount.toLocaleString()}`, 'info');
    }
    
    // Update dropdown
    renderPlayerDropdown();
    
    // Reset display
    currentPlayer = null;
    currentBid = { teamId: null, teamName: null, amount: 0 };
    timer.textContent = '30';
    
    renderCurrentPlayer(null);
    updateBidDisplay();
});

socket.on('auction-reset', (data) => {
    teams = data.teams;
    
    if (selectedTeam) {
        selectedTeam = teams.find(t => t.id === selectedTeam.id);
        updateTeamMoney();
        renderTeamRoster();
    }
    
    currentPlayer = null;
    currentBid = { teamId: null, teamName: null, amount: 0 };
    timer.textContent = '30';
    
    renderCurrentPlayer(null);
    updateBidDisplay();
    
    showNotification('Auction has been reset!', 'info');
});

socket.on('error', (data) => {
    alert(data.message);
});

// Notification system
function showNotification(message, type) {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 15px 25px;
        background: ${type === 'success' ? '#4caf50' : type === 'warning' ? '#ff9800' : '#2196f3'};
        color: white;
        border-radius: 5px;
        box-shadow: 0 5px 20px rgba(0,0,0,0.3);
        z-index: 1000;
        animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// Add animation styles
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from {
            transform: translateX(400px);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }
    
    @keyframes slideOut {
        from {
            transform: translateX(0);
            opacity: 1;
        }
        to {
            transform: translateX(400px);
            opacity: 0;
        }
    }
`;
document.head.appendChild(style);

// Initialize on load
init();