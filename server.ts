import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = 3000;
const STATE_FILE = path.join(__dirname, 'server_state.json');

// --- Types ---
interface Task {
  id: string;
  name: string;
  startDate: string; // ISO
  endDate: string; // ISO
  x: number;
  y: number;
  visible: boolean;
  history: any[];
  color?: string;
}

interface Keyframe {
  id: string;
  image: string;
  startDate: string; // ISO
  endDate: string; // ISO
  progress: number;
  subtitle: string;
  description: string;
  narration?: string;
  usePreviousNarration?: boolean;
  audioData?: string;
  audioName?: string;
}

interface OverlayConfig {
  // ... (simplified for brevity, just need to store it)
  [key: string]: any;
}

interface AppState {
  projectStartDate: string; // ISO
  projectEndDate: string; // ISO
  keyframes: Keyframe[];
  tasks: Task[];
  overlayConfig: OverlayConfig;
}

// --- Initial State ---
const DEFAULT_STATE: AppState = {
  projectStartDate: new Date(2026, 0, 1).toISOString(),
  projectEndDate: new Date(2027, 11, 31).toISOString(),
  keyframes: [],
  tasks: [],
  overlayConfig: {
    fontFamily: 'Inter, sans-serif',
    fontWeight: '900',
    primaryColor: '#2563eb',
    accentColor: '#1e3a8a',
    textColorPrimary: '#2563eb',
    textColorSecondary: '#64748b',
    monthActiveBg: '#e2dc8e',
    monthInactiveBg: '#f3d2d2',
    monthPastBg: '#b3b3b3',
    monthNextBg: '#f3d2d2',
    monthActiveScale: 1.15,
    monthInactiveScale: 0.9,
    monthActiveFontSize: 14,
    monthTextColor: '#f5f5f5',
    monthBorderRadius: 9,
    overlayOpacity: 0.95,
    fontSizeBase: 1.0,
    progressStrokeWidth: 14,
    timelineHeight: 0.1,
    timelineLabelShow: true,
    timelineLabelText: 'TIMELINE',
    timelineLabelColor: '#b7c6e6',
    timelineLabelFontSize: 12,
    timelineLabelX: 0.04,
    timelineLabelY: 0.24,
    timelineLabelFontFamily: 'Inter, sans-serif',
    timelineLabelFontWeight: '900',
    timelineProgressBarShow: false,
    timelineProgressBarColor: '#2563eb',
    timelineProgressBarHeight: 4,
    timelineProgressBarOpacity: 1.0,
    circleX: 0.07,
    circleY: 0.19,
    circleScale: 2.1,
    circleColor: '#d8556f',
    circleOpacity: 1.0,
    circleShowLabel: true,
    circleRectShow: false,
    circleRectColor: '#000000',
    circleRectOpacity: 0.59,
    circleRectWidth: 147,
    circleRectHeight: 500,
    circleRectBorderRadius: 4,
    circleRectX: 0.05,
    circleRectY: 0.47,
    circleLabelPosition: 'top',
    circleLabelDistance: 9,
    circleLabelColor: '#64748b',
    circleLabelFontFamily: 'Inter, sans-serif',
    circleLabelFontSize: 5,
    circleLabelLine1: 'PROJECT',
    circleLabelLine2: 'PROGRESS',
    timelineYearFontSize: 10,
    timelineYearColor: '#41599b',
    timelineYearFontWeight: '900',
    timelineMonthFontSize: 9,
    timelineMonthFontWeight: '900',
    timelineMonthOpacity: 1.0,
    timelineBgColor: '#ffffff',
    taskX: 0.04,
    taskY: 0.31,
    taskSpacingY: 0.15,
    taskPrimaryColor: '#ea580c',
    taskCircleBgColor: '#ffffff',
    taskCircleScale: 1.8,
    taskLabelBgColor: '#5c3a33',
    taskLabelBgOpacity: 0,
    taskLabelBorderShow: false,
    taskOpacity: 1.0,
    taskFontSize: 7,
    taskFontFamily: 'Inter, sans-serif',
    taskFontWeight: '900',
    taskLabelPosition: 'bottom',
    taskPercentFontSize: 10,
    narrationBarShow: true,
    narrationFontFamily: 'Inter, sans-serif',
    narrationFontSize: 10,
  }
};

let currentState: AppState = { ...DEFAULT_STATE };

// --- Persistence ---
const loadState = () => {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = fs.readFileSync(STATE_FILE, 'utf-8');
      currentState = JSON.parse(data);
      console.log('State loaded from disk');
    }
  } catch (e) {
    console.error('Failed to load state:', e);
  }
};

const saveState = () => {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(currentState, null, 2));
  } catch (e) {
    console.error('Failed to save state:', e);
  }
};

loadState();

async function startServer() {
  const app = express();

  // API Routes
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  // Vite Middleware
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production (if built)
    app.use(express.static(path.join(__dirname, 'dist')));
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // WebSocket Server
  const wss = new WebSocketServer({ 
    server,
    maxPayload: 500 * 1024 * 1024 // 500MB
  });

  wss.on('connection', (ws) => {
    console.log('Client connected');

    ws.on('error', (error) => {
      console.error('WebSocket client error:', error);
    });

    // Send initial state
    ws.send(JSON.stringify({ type: 'INIT', payload: currentState }));

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());

        switch (data.type) {
          case 'UPDATE_STATE':
            // Merge updates
            currentState = { ...currentState, ...data.payload };
            saveState();
            // Broadcast to ALL clients (including sender to confirm sync)
            broadcast(JSON.stringify({ type: 'STATE_UPDATED', payload: currentState }));
            break;

          case 'RESET_STATE':
            console.log('Processing RESET_STATE...');
            // Deep copy to ensure no reference retention
            currentState = JSON.parse(JSON.stringify(DEFAULT_STATE));
            saveState();
            broadcast(JSON.stringify({ type: 'STATE_RESET', payload: currentState }));
            console.log('Reset complete, broadcast sent.');
            break;
            
          case 'REQUEST_SYNC':
             ws.send(JSON.stringify({ type: 'INIT', payload: currentState }));
             break;
        }
      } catch (e) {
        console.error('Error processing message:', e);
      }
    });

    ws.on('close', () => {
      console.log('Client disconnected');
    });
  });

  function broadcast(msg: string) {
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  }
}

startServer();
