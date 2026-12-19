## 1. Create Service File

**Create the service file:**
```bash
sudo nano /etc/systemd/system/kiosk.service
```

**kiosk.service**
```ini
[Unit]
Description=Kiosk Service (Printer + System Control)
Documentation=https://your-docs-url.com
After=network.target sound.target
Wants=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/kiosk
ExecStart=/usr/local/bin/node /opt/kiosk/server.js
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal
SyslogIdentifier=kiosk
Environment=NODE_ENV=production
Environment=PORT=5000
Environment=PRINTER_TYPE=usb
Environment=PRINTER_USB_PATH=/dev/usb/lp0
Environment=PRINTER_BT_PATH=/dev/rfcomm0
Environment=PRINTER_FALLBACK_DIR=/tmp/prints
Environment=SHUTDOWN_TOKEN=your_secure_token_here

# Security hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/tmp/prints /var/log/kiosk
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true

[Install]
WantedBy=multi-user.target
```

## 2. Directory Structure

```bash
# Create directories
sudo mkdir -p /opt/kiosk
sudo mkdir -p /var/log/kiosk
sudo mkdir -p /tmp/prints

# Set permissions
sudo chown -R root:root /opt/kiosk
sudo chmod 755 /opt/kiosk
sudo chmod 777 /tmp/prints
```

## 3. Complete Server Code

**/opt/kiosk/server.js**
```javascript
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

// Import printer service
const printerService = require('./printerService');

const app = express();
const PORT = process.env.PORT || 5000;

// Security token for shutdown/reboot
const SHUTDOWN_TOKEN = process.env.SHUTDOWN_TOKEN || 'your_secure_token_here';

// Middleware
app.use(cors());
app.use(express.json());

// Logging utility
const logFile = '/var/log/kiosk/service.log';
const log = (message, level = 'INFO') => {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${level}] ${message}\n`;
    console.log(logMessage.trim());
    
    // Ensure log directory exists
    const logDir = path.dirname(logFile);
    if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
    }
    
    fs.appendFile(logFile, logMessage, (err) => {
        if (err) console.error('Error writing to log:', err);
    });
};

// ============ PRINTER ENDPOINTS ============

// Print Endpoint
app.post('/api/kiosk/print', async (req, res) => {
    try {
        const { ticketData } = req.body;
        if (!ticketData || !ticketData.queue_number) {
            return res.status(400).json({
                success: false,
                message: 'Invalid ticket data structure'
            });
        }

        const result = await printerService.printTicket(ticketData);
        log(`Print job completed: ${ticketData.queue_number} for ${ticketData.patient_name || 'Walk-in'}`);
        res.json({ success: true, ...result });
    } catch (error) {
        log(`Print error: ${error.message}`, 'ERROR');
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Check Printer Hardware Status
app.get('/api/kiosk/printer-status', async (req, res) => {
    try {
        const status = await printerService.detectPrinter();
        res.json({ success: true, status });
    } catch (error) {
        log(`Printer status error: ${error.message}`, 'ERROR');
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Printer Test Endpoint
app.post('/api/kiosk/printer-test', async (req, res) => {
    try {
        const testData = {
            office: 'TESTING',
            queue_number: 'T-000',
            patient_name: 'TEST PRINT',
            date: new Date().toLocaleDateString(),
            time: new Date().toLocaleTimeString(),
            wait_time: '0 mins'
        };
        const result = await printerService.printTicket(testData);
        log('Test print completed');
        res.json({
            success: true,
            message: 'Test page sent to queue',
            ...result
        });
    } catch (error) {
        log(`Test print error: ${error.message}`, 'ERROR');
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// ============ SYSTEM CONTROL ENDPOINTS ============

// Health check endpoint
app.get('/api/system/health', async (req, res) => {
    try {
        const printerStatus = await printerService.detectPrinter();
        res.json({
            success: true,
            status: 'online',
            service: 'kiosk-service',
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
            printer: printerStatus,
            system: {
                hostname: require('os').hostname(),
                platform: require('os').platform(),
                release: require('os').release(),
                memory: {
                    total: Math.round(require('os').totalmem() / 1024 / 1024) + 'MB',
                    free: Math.round(require('os').freemem() / 1024 / 1024) + 'MB'
                },
                cpu: require('os').cpus().length + ' cores'
            }
        });
    } catch (error) {
        res.json({
            success: true,
            status: 'online',
            service: 'kiosk-service',
            uptime: process.uptime(),
            timestamp: new Date().toISOString()
        });
    }
});

// Shutdown endpoint
app.post('/api/system/shutdown', (req, res) => {
    // Verify token
    const token = req.headers.authorization;
    if (token !== SHUTDOWN_TOKEN) {
        log(`WARNING: Unauthorized shutdown attempt from ${req.ip}`, 'WARN');
        return res.status(401).json({
            success: false,
            error: 'Unauthorized',
            message: 'Invalid shutdown token'
        });
    }

    log(`Shutdown command received from ${req.ip}`);

    // Send response immediately
    res.json({
        success: true,
        message: 'Shutdown command received. System will power off in 3 seconds.',
        delay: 3,
        timestamp: new Date().toISOString()
    });

    // Execute shutdown with delay
    setTimeout(() => {
        log('Executing system shutdown...');
        exec('sudo shutdown -h now', (error, stdout, stderr) => {
            if (error) {
                log(`ERROR: Shutdown failed: ${error.message}`, 'ERROR');
                return;
            }
            if (stderr) {
                log(`STDERR: ${stderr}`, 'ERROR');
                return;
            }
            log(`Shutdown executed successfully: ${stdout}`);
        });
    }, 3000);
});

// Cancel shutdown endpoint
app.post('/api/system/cancel-shutdown', (req, res) => {
    const token = req.headers.authorization;
    if (token !== SHUTDOWN_TOKEN) {
        return res.status(401).json({
            success: false,
            error: 'Unauthorized'
        });
    }

    log('Cancelling shutdown...');
    exec('sudo shutdown -c', (error, stdout, stderr) => {
        if (error) {
            log(`ERROR: Failed to cancel shutdown: ${error.message}`, 'ERROR');
            return res.status(500).json({
                success: false,
                error: 'Failed to cancel shutdown',
                details: error.message
            });
        }
        log('Shutdown cancelled successfully');
        res.json({
            success: true,
            message: 'Shutdown cancelled successfully',
            timestamp: new Date().toISOString()
        });
    });
});

// Reboot endpoint
app.post('/api/system/reboot', (req, res) => {
    const token = req.headers.authorization;
    if (token !== SHUTDOWN_TOKEN) {
        return res.status(401).json({
            success: false,
            error: 'Unauthorized'
        });
    }

    log(`Reboot command received from ${req.ip}`);
    res.json({
        success: true,
        message: 'Reboot command received. System will reboot in 3 seconds.',
        delay: 3,
        timestamp: new Date().toISOString()
    });

    setTimeout(() => {
        log('Executing system reboot...');
        exec('sudo reboot', (error, stdout, stderr) => {
            if (error) {
                log(`ERROR: Reboot failed: ${error.message}`, 'ERROR');
                return;
            }
            log(`Reboot executed successfully: ${stdout}`);
        });
    }, 3000);
});

// ============ ERROR HANDLING ============

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: 'Not Found',
        message: `Endpoint ${req.method} ${req.path} not found`
    });
});

// Error handling middleware
app.use((err, req, res, next) => {
    log(`Unhandled error: ${err.message}`, 'ERROR');
    res.status(500).json({
        success: false,
        error: 'Internal server error',
        message: err.message
    });
});

// ============ START SERVER ============

app.listen(PORT, '0.0.0.0', () => {
    log(`🚀 Kiosk Service running on port ${PORT}`);
    log(`📍 Access at: http://localhost:${PORT}`);
    log(`🖨️  Printer endpoints available at /api/kiosk/*`);
    log(`⚡ System endpoints available at /api/system/*`);
    log(`🔒 Security token: ${SHUTDOWN_TOKEN.substring(0, 10)}...`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    log('Received SIGTERM signal, shutting down gracefully...');
    process.exit(0);
});

process.on('SIGINT', () => {
    log('Received SIGINT signal, shutting down gracefully...');
    process.exit(0);
});
```

## 4. Complete Printer Service

Make sure your printer service is in the same directory:

**/opt/kiosk/printerService.js**
```javascript
// micro-services/kiosk/printerService.js
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

class PrinterService {
  constructor() {
    this.usbPath = process.env.PRINTER_USB_PATH || '/dev/usb/lp0';
    this.btPath = process.env.PRINTER_BT_PATH || '/dev/rfcomm0';
    this.connectionType = process.env.PRINTER_TYPE || 'usb'; // 'usb' | 'bluetooth' | 'file'
    this.fallbackDir = process.env.PRINTER_FALLBACK_DIR || '/tmp/prints';

    if (!fs.existsSync(this.fallbackDir)) {
      fs.mkdirSync(this.fallbackDir, { recursive: true });
    }
  }

  // ESC/POS Commands
  get ESC_POS() {
    return {
      INIT: Buffer.from([0x1B, 0x40]),
      ALIGN_CENTER: Buffer.from([0x1B, 0x61, 0x01]),
      ALIGN_LEFT: Buffer.from([0x1B, 0x61, 0x00]),
      ALIGN_RIGHT: Buffer.from([0x1B, 0x61, 0x02]),
      TXT_BOLD_ON: Buffer.from([0x1B, 0x45, 0x01]),
      TXT_BOLD_OFF: Buffer.from([0x1B, 0x45, 0x00]),
      TXT_DOUBLE_HEIGHT: Buffer.from([0x1D, 0x21, 0x01]),
      TXT_DOUBLE_SIZE: Buffer.from([0x1D, 0x21, 0x11]),
      TXT_NORMAL: Buffer.from([0x1D, 0x21, 0x00]),
      FEED_CUT: Buffer.from([0x1D, 0x56, 0x41, 0x03]), // Partial cut with feed
      LINE_FEED: Buffer.from([0x0A]),
    };
  }

  // Format payload into standard ESC/POS Buffer
  formatTicket(ticketData) {
    const { office, queue_number, date, time } = ticketData;
    const cmds = this.ESC_POS;

    // Combine date and time into single line
    const dateTime = date && time ? `${date} ${time}` : (date || time || new Date().toLocaleString());

    const parts = [
      cmds.INIT,
      cmds.ALIGN_CENTER,
      cmds.TXT_BOLD_ON,
      Buffer.from('PURPLE RAIN CLINIC\n', 'utf8'),
      cmds.TXT_NORMAL,
      Buffer.from('Queue Slip\n', 'utf8'),
      Buffer.from('--------------------------------\n', 'utf8'),
      
      cmds.TXT_BOLD_ON,
      Buffer.from(`OFFICE: ${office ? office.toUpperCase() : 'GENERAL'}\n\n`, 'utf8'),
      
      cmds.TXT_DOUBLE_SIZE,
      Buffer.from(`${queue_number}\n\n`, 'utf8'),
      
      cmds.TXT_NORMAL,
      cmds.TXT_BOLD_OFF,
      Buffer.from(`${dateTime}\n`, 'utf8'),
      
      Buffer.from('--------------------------------\n', 'utf8'),
      Buffer.from('Please wait for your number\nto be called.\n\n\n', 'utf8'),
      cmds.FEED_CUT
    ];

    return Buffer.concat(parts);
  }

  // Detect active target printer
  async detectPrinter() {
    const target = this.connectionType === 'bluetooth' ? this.btPath : this.usbPath;
    try {
      await fs.promises.access(target, fs.constants.W_OK);
      return { available: true, target, type: this.connectionType };
    } catch {
      return { available: false, target, type: this.connectionType };
    }
  }

  // Raw transmission handler
  async sendToPrinter(buffer) {
    const status = await this.detectPrinter();

    if (status.available) {
      return new Promise((resolve, reject) => {
        fs.writeFile(status.target, buffer, (err) => {
          if (err) return reject(err);
          resolve({ success: true, method: status.type, destination: status.target });
        });
      });
    }

    // Fallback: Dump to local disk directory if hardware isn't attached
    const fallbackPath = path.join(this.fallbackDir, `ticket-${Date.now()}.bin`);
    await fs.promises.writeFile(fallbackPath, buffer);
    return { success: true, method: 'fallback_file', destination: fallbackPath };
  }

  async printTicket(ticketData) {
    const rawBuffer = this.formatTicket(ticketData);
    return await this.sendToPrinter(rawBuffer);
  }
}

module.exports = new PrinterService();
```

## 5. Install Dependencies

```bash
cd /opt/kiosk
npm init
npm install cors dotenv express
```

## 6. Environment Configuration

**/opt/kiosk-/.env**
```env
# Server Configuration
PORT=5000
NODE_ENV=production

# Printer Configuration
PRINTER_TYPE=usb
PRINTER_USB_PATH=/dev/usb/lp0
PRINTER_BT_PATH=/dev/rfcomm0
PRINTER_FALLBACK_DIR=/tmp/prints

# Security
SHUTDOWN_TOKEN=your_secure_token_here
```

## 7. Enable and Start the Service

```bash
# Reload systemd
sudo systemctl daemon-reload

# Enable service to start on boot
sudo systemctl enable kiosk.service

# Start the service
sudo systemctl start kiosk.service

# Check status
sudo systemctl status kiosk.service

# View logs
sudo journalctl -u kiosk -f

# View logs with timestamps
sudo journalctl -u kiosk --output=short-iso

# View last 100 lines
sudo journalctl -u kiosk -n 100
```

## 8. Useful Systemd Commands

```bash
# Stop the service
sudo systemctl stop kiosk.service

# Restart the service
sudo systemctl restart kiosk.service

# Reload service without restarting (for config changes)
sudo systemctl reload kiosk.service

# Check if service is running
sudo systemctl is-active kiosk.service

# Check if service is enabled
sudo systemctl is-enabled kiosk.service

# View full status with details
sudo systemctl status kiosk.service -l

# View real-time logs
sudo journalctl -u kiosk -f

# View logs from last hour
sudo journalctl -u kiosk --since "1 hour ago"

# View logs with specific priority
sudo journalctl -u kiosk -p err

# Reset service if it's in failed state
sudo systemctl reset-failed kiosk.service
```

## 9. Test the Service

```bash
# Test health endpoint
curl http://localhost:5000/api/system/health

# Test printer status
curl http://localhost:5000/api/kiosk/printer-status

# Test shutdown (replace with your token)
curl -X POST http://localhost:5000/api/system/shutdown \
  -H "Authorization: your_secure_token_here" \
  -H "Content-Type: application/json"

# Test print
curl -X POST http://localhost:5000/api/kiosk/printer-test
```

## 10. Update Your Vue.js Frontend

**frontend/.env**
```env
# Point to the local kiosk service
VITE_KIOSK_API_URL=http://localhost:5000
VITE_SHUTDOWN_TOKEN=your_secure_token_here
```

**Note:** Since the Vue app and the kiosk service run on the same machine, you can use `localhost` or `127.0.0.1` directly.



┌─────────────────────────────────────────────────────────────┐
│                     Vue.js Frontend                        │
│                   (KioskCheckinView.vue)                   │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          │ 1. POST /api/kiosk/checkin
                          │    (with phone number)
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                    Main Backend API                        │
│                (backend/controllers/kioskController)        │
│                                                           │
│  Returns: { ticket: { queue_number, office,               │
│             waiting_position,               │
│             patient_facility_code } }                     │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          │ 2. Ticket data stored in store
                          │    and ticketData ref
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                     Vue.js Frontend                        │
│                   Show Success Dialog                      │
│                   Call printerService.printTicket()        │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          │ 3. POST /api/kiosk/print
                          │    (with ticketData)
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                 Kiosk Microservice                         │
│              (Port 5000 - /opt/kiosk/)                    │
│                                                           │
│  - Prints ticket via USB/Bluetooth printer                │
│  - Handles system shutdown/reboot                         │
│  - Returns { success: true }                              │
└─────────────────────────────────────────────────────────────┘