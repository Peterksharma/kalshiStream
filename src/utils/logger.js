import winston from 'winston';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config/config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Create logs directory if it doesn't exist
import fs from 'fs';
const logsDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Define log format
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// Create logger instance
const logger = winston.createLogger({
  level: config.logging.level,
  format: logFormat,
  transports: [
    // Console transport
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
    // File transport
    new winston.transports.File({
      filename: config.logging.file,
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    }),
    // Error file transport
    new winston.transports.File({
      filename: path.join(logsDir, 'error.log'),
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
    })
  ]
});

// Add request logging for API calls
export const logApiRequest = (method, path, statusCode, responseTime) => {
  logger.info('API Request', {
    method,
    path,
    statusCode,
    responseTime: `${responseTime}ms`
  });
};

// Add trading activity logging
export const logTrade = (action, marketId, side, quantity, price, orderId) => {
  logger.info('Trade Executed', {
    action,
    marketId,
    side,
    quantity,
    price,
    orderId,
    timestamp: new Date().toISOString()
  });
};

// Add position logging
export const logPosition = (marketId, side, quantity, avgPrice, pnl) => {
  logger.info('Position Update', {
    marketId,
    side,
    quantity,
    avgPrice,
    pnl,
    timestamp: new Date().toISOString()
  });
};

export default logger;
