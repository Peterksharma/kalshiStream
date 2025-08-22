#!/usr/bin/env node

import TradingBot from './tradingBot.js';
import logger from './utils/logger.js';
import { config } from './config/config.js';

/**
 * Main entry point for the Kalshi Trading Bot
 */
class TradingBotApp {
  constructor() {
    this.tradingBot = new TradingBot();
    this.shutdownHandlers = [];
    this.isShuttingDown = false;
  }

  /**
   * Starts the trading bot application
   */
  async start() {
    try {
      logger.info('Starting Kalshi Trading Bot Application...');
      
      // Set up graceful shutdown handlers
      this.setupGracefulShutdown();
      
      // Initialize the trading bot
      await this.tradingBot.initialize();
      
      // Start the trading bot if trading is enabled
      if (config.trading.enabled) {
        await this.tradingBot.start();
        logger.info('Trading bot is now running and actively trading');
      } else {
        logger.info('Trading bot initialized but trading is disabled');
      }
      
      // Keep the application running
      this.keepAlive();
      
    } catch (error) {
      logger.error('Failed to start trading bot application', { error: error.message });
      process.exit(1);
    }
  }

  /**
   * Sets up graceful shutdown handlers
   */
  setupGracefulShutdown() {
    // Handle SIGINT (Ctrl+C)
    process.on('SIGINT', () => {
      logger.info('Received SIGINT signal, initiating graceful shutdown...');
      this.gracefulShutdown();
    });

    // Handle SIGTERM
    process.on('SIGTERM', () => {
      logger.info('Received SIGTERM signal, initiating graceful shutdown...');
      this.gracefulShutdown();
    });

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception', { error: error.message, stack: error.stack });
      this.gracefulShutdown();
    });

    // Handle unhandled promise rejections
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled promise rejection', { reason, promise });
      this.gracefulShutdown();
    });
  }

  /**
   * Performs graceful shutdown
   */
  async gracefulShutdown() {
    if (this.isShuttingDown) {
      return;
    }

    this.isShuttingDown = true;
    logger.info('Initiating graceful shutdown...');

    try {
      // Stop the trading bot
      if (this.tradingBot.isRunning) {
        await this.tradingBot.stop();
      }

      // Execute additional shutdown handlers
      for (const handler of this.shutdownHandlers) {
        try {
          await handler();
        } catch (error) {
          logger.error('Shutdown handler failed', { error: error.message });
        }
      }

      logger.info('Graceful shutdown completed');
      process.exit(0);

    } catch (error) {
      logger.error('Graceful shutdown failed', { error: error.message });
      process.exit(1);
    }
  }

  /**
   * Adds a shutdown handler
   */
  addShutdownHandler(handler) {
    this.shutdownHandlers.push(handler);
  }

  /**
   * Keeps the application running
   */
  keepAlive() {
    // Log status periodically
    setInterval(() => {
      if (!this.isShuttingDown) {
        const status = this.tradingBot.getStatus();
        logger.info('Application Status', status);
      }
    }, 60 * 1000); // Log status every minute

    // Keep the process alive
    process.stdin.resume();
  }

  /**
   * Gets application status
   */
  getStatus() {
    return {
      app: {
        isShuttingDown: this.isShuttingDown,
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        pid: process.pid
      },
      tradingBot: this.tradingBot.getStatus()
    };
  }
}

/**
 * CLI Commands
 */
class CLI {
  constructor(app) {
    this.app = app;
    this.commands = new Map();
    this.setupCommands();
  }

  /**
   * Sets up available CLI commands
   */
  setupCommands() {
    this.commands.set('status', () => this.showStatus());
    this.commands.set('start', () => this.startTrading());
    this.commands.set('stop', () => this.stopTrading());
    this.commands.set('strategies', () => this.showStrategies());
    this.commands.set('help', () => this.showHelp());
  }

  /**
   * Shows application status
   */
  showStatus() {
    const status = this.app.getStatus();
    console.log('\n=== Application Status ===');
    console.log(`PID: ${status.app.pid}`);
    console.log(`Uptime: ${Math.floor(status.app.uptime / 60)} minutes`);
    console.log(`Memory: ${Math.round(status.app.memory.heapUsed / 1024 / 1024)} MB`);
    console.log(`Trading Bot Running: ${status.tradingBot.isRunning}`);
    console.log(`WebSocket Connected: ${status.tradingBot.websocketConnected}`);
    console.log(`Active Strategies: ${status.tradingBot.activeStrategies}/${status.tradingBot.strategiesCount}`);
  }

  /**
   * Starts trading
   */
  async startTrading() {
    try {
      if (!this.app.tradingBot.isRunning) {
        await this.app.tradingBot.start();
        console.log('Trading started successfully');
      } else {
        console.log('Trading is already running');
      }
    } catch (error) {
      console.error('Failed to start trading:', error.message);
    }
  }

  /**
   * Stops trading
   */
  async stopTrading() {
    try {
      if (this.app.tradingBot.isRunning) {
        await this.app.tradingBot.stop();
        console.log('Trading stopped successfully');
      } else {
        console.log('Trading is not running');
      }
    } catch (error) {
      console.error('Failed to stop trading:', error.message);
    }
  }

  /**
   * Shows strategy information
   */
  showStrategies() {
    const strategies = this.app.tradingBot.getAllStrategiesInfo();
    console.log('\n=== Strategy Information ===');
    
    for (const [name, info] of Object.entries(strategies)) {
      console.log(`\n${name.toUpperCase()}:`);
      console.log(`  Active: ${info.isActive}`);
      console.log(`  Total Trades: ${info.totalTrades}`);
      console.log(`  Win Rate: ${info.winRate}`);
      console.log(`  PnL: ${info.pnl}`);
      console.log(`  Positions: ${info.positions}`);
      console.log(`  Open Orders: ${info.openOrders}`);
    }
  }

  /**
   * Shows help information
   */
  showHelp() {
    console.log('\n=== Available Commands ===');
    console.log('status     - Show application status');
    console.log('start      - Start trading');
    console.log('stop       - Stop trading');
    console.log('strategies - Show strategy information');
    console.log('help       - Show this help message');
    console.log('quit       - Exit the application');
  }

  /**
   * Handles CLI input
   */
  handleInput(input) {
    const command = input.trim().toLowerCase();
    
    if (command === 'quit' || command === 'exit') {
      console.log('Exiting...');
      this.app.gracefulShutdown();
      return;
    }

    if (this.commands.has(command)) {
      this.commands.get(command)();
    } else {
      console.log(`Unknown command: ${command}. Type 'help' for available commands.`);
    }
  }

  /**
   * Starts CLI interface
   */
  start() {
    console.log('\n=== Kalshi Trading Bot CLI ===');
    console.log('Type "help" for available commands');
    console.log('Type "quit" to exit\n');

    process.stdin.on('data', (data) => {
      this.handleInput(data.toString());
    });
  }
}

/**
 * Main function
 */
async function main() {
  try {
    // Create and start the application
    const app = new TradingBotApp();
    await app.start();

    // Start CLI interface
    const cli = new CLI(app);
    cli.start();

  } catch (error) {
    logger.error('Application startup failed', { error: error.message });
    process.exit(1);
  }
}

// Start the application if this file is run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    logger.error('Unhandled error in main function', { error: error.message });
    process.exit(1);
  });
}

export default TradingBotApp;
