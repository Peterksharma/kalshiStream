import { config } from './config/config.js';
import { KalshiAPI } from './api/kalshiApi.js';
import { KalshiWebSocket } from './websocket/kalshiWebSocket.js';
import FootballMeanReversionStrategy from './strategies/meanReversionStrategy.js';
import logger from './utils/logger.js';

/**
 * Main Trading Bot Class
 * Orchestrates API connections, WebSocket data, and trading strategies
 */
class TradingBot {
  constructor() {
    this.api = new KalshiAPI();
    this.websocket = new KalshiWebSocket();
    this.strategy = new FootballMeanReversionStrategy(config);
    
    this.isRunning = false;
    this.healthCheckInterval = null;
    this.performanceReportInterval = null;
    
    // Connect WebSocket ticker data to strategy
    this.websocket.on('ticker', (tickerData) => {
      this.strategy.processTickerData(tickerData);
    });
  }

  /**
   * Initializes the trading bot
   */
  async initialize() {
    try {
      logger.info('Initializing Kalshi Trading Bot...');
      
      // Test API connection
      logger.info('Testing API connection...');
      await this.api.testConnection();
      logger.info('API connection test successful');
      
      // Initialize WebSocket
      logger.info('Initializing WebSocket connection...');
      await this.websocket.connect();
      logger.info('WebSocket connection successful');
      
      // Subscribe to football markets
      await this.subscribeToFootballMarkets();
      
      // Start monitoring
      this.startMonitoring();
      
      logger.info('Trading bot initialization completed');
      return true;
      
    } catch (error) {
      logger.error('Failed to initialize trading bot', { error: error.message });
      throw error;
    }
  }

  /**
   * Subscribe to football-related markets
   */
  async subscribeToFootballMarkets() {
    try {
      logger.info('Discovering football markets...');
      
      // Get more markets to find football ones
      const markets = await this.api.getMarkets(500);
      
      if (markets.markets) {
        const footballMarkets = markets.markets.filter(market => {
          const text = `${market.ticker} ${market.title}`.toUpperCase();
          return ['NFL', 'NFLGAME', 'NFLWINS', 'NFLPLAYOFF', 'NFLMVP', 'NFLAFCCHAMP', 'NFLNFCCHAMP',
                  'SUPERBOWL', 'PLAYOFF', 'CHAMPIONSHIP', 'FOOTBALL'].some(keyword => 
            text.includes(keyword)
          );
        });
        
        logger.info(`Found ${footballMarkets.length} football markets`);
        
        if (footballMarkets.length === 0) {
          // If no football markets, let's get some active markets for testing
          const testMarkets = markets.markets.filter(market => 
            market.status === 'active'
          ).slice(0, 10);
          
          logger.info(`No football markets found, using ${testMarkets.length} active markets for testing`);
          
          for (const market of testMarkets) {
            logger.info(`Test market: ${market.ticker} - ${market.title}`);
            
            // Store market info for strategy
            this.strategy.addTestMarket(market.id, market.ticker, market.title);
          }
          
          // Subscribe to general ticker feed
          this.websocket.subscribe('ticker', {});
          
        } else {
          // Subscribe to ticker data for football markets
          for (const market of footballMarkets) {
            if (market.status === 'active') {
              logger.info(`Subscribing to football market: ${market.ticker} - ${market.title}`);
              
              // Subscribe to ticker channel for this market
              this.websocket.subscribe('ticker', { market_id: market.id });
            }
          }
          
          // Log some example markets
          footballMarkets.slice(0, 5).forEach(market => {
            logger.info(`Football market: ${market.ticker} - ${market.title} (${market.status})`);
          });
        }
      }
      
    } catch (error) {
      logger.error('Failed to subscribe to football markets', { error: error.message });
    }
  }

  /**
   * Starts monitoring and health checks
   */
  startMonitoring() {
    // Health check every minute
    this.healthCheckInterval = setInterval(() => {
      this.performHealthCheck();
    }, config.monitoring.healthCheckInterval);
    
    // Performance report every 5 minutes
    this.performanceReportInterval = setInterval(() => {
      this.generatePerformanceReport();
    }, config.monitoring.performanceReportInterval);
    
    logger.info('Monitoring started');
  }

  /**
   * Performs health check
   */
  performHealthCheck() {
    const health = {
      timestamp: new Date().toISOString(),
      api: this.api.isConnected(),
      websocket: this.websocket.isConnected,
      strategy: this.strategy.getStatus(),
      memory: process.memoryUsage()
    };
    
    logger.debug('Health check', health);
    
    // Log strategy status periodically
    if (this.strategy.totalTrades > 0) {
      const status = this.strategy.getStatus();
      console.log(`📊 Strategy Status: ${status.activePositions}/${status.maxPositions} positions | Profit: $${status.totalProfit.toFixed(2)} | Win Rate: ${status.winRate.toFixed(1)}%`);
    }
  }

  /**
   * Generates performance report
   */
  generatePerformanceReport() {
    const status = this.strategy.getStatus();
    
    console.log('\n📈 === PERFORMANCE REPORT ===');
    console.log(`Strategy: ${status.name}`);
    console.log(`Paper Trading: ${status.paperTrading ? 'Yes' : 'No'}`);
    console.log(`Active Positions: ${status.activePositions}/${status.maxPositions}`);
    console.log(`Total Trades: ${status.totalTrades}`);
    console.log(`Winning Trades: ${status.winningTrades}`);
    console.log(`Win Rate: ${status.winRate.toFixed(1)}%`);
    console.log(`Total Profit: $${status.totalProfit.toFixed(2)}`);
    console.log(`Lookback Period: ${status.lookbackPeriod}`);
    console.log(`Deviation Threshold: ${status.deviationThreshold}`);
    console.log('==============================\n');
    
    logger.info('Performance report generated', status);
  }

  /**
   * Gets the current status of the bot
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      api: this.api.isConnected(),
      websocket: this.websocket.isConnected,
      strategy: this.strategy.getStatus(),
      uptime: process.uptime()
    };
  }

  /**
   * Starts the trading bot
   */
  async start() {
    if (this.isRunning) {
      logger.warn('Trading bot is already running');
      return;
    }
    
    try {
      await this.initialize();
      this.isRunning = true;
      logger.info('Trading bot started successfully');
      
      // Show initial status
      const status = this.getStatus();
      console.log('\n🚀 Kalshi Football Trading Bot Started!');
      console.log(`API Connected: ${status.api ? '✅' : '❌'}`);
      console.log(`WebSocket Connected: ${status.websocket ? '✅' : '❌'}`);
      console.log(`Strategy: ${status.strategy.name}`);
      console.log(`Paper Trading: ${status.strategy.paperTrading ? 'Enabled' : 'Disabled'}`);
      console.log('\n📡 Listening for football market opportunities...\n');
      
    } catch (error) {
      logger.error('Failed to start trading bot', { error: error.message });
      throw error;
    }
  }

  /**
   * Stops the trading bot
   */
  async stop() {
    if (!this.isRunning) {
      logger.warn('Trading bot is not running');
      return;
    }
    
    try {
      // Stop monitoring
      if (this.healthCheckInterval) {
        clearInterval(this.healthCheckInterval);
        this.healthCheckInterval = null;
      }
      
      if (this.performanceReportInterval) {
        clearInterval(this.performanceReportInterval);
        this.performanceReportInterval = null;
      }
      
      // Disconnect WebSocket
      if (this.websocket) {
        this.websocket.disconnect();
      }
      
      this.isRunning = false;
      logger.info('Trading bot stopped successfully');
      
    } catch (error) {
      logger.error('Failed to stop trading bot', { error: error.message });
    }
  }

  /**
   * Graceful shutdown
   */
  async shutdown() {
    logger.info('Initiating graceful shutdown...');
    await this.stop();
    logger.info('Graceful shutdown completed');
  }
}

export default TradingBot;
