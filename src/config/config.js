import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const config = {
  kalshi: {
    apiKeyId: process.env.KALSHI_API_KEY_ID || '',
    privateKeyPath: process.env.KALSHI_PRIVATE_KEY_PATH || './testKey.txt',
    baseUrl: process.env.KALSHI_BASE_URL || 'https://demo-api.kalshi.co',
    wsUrl: process.env.KALSHI_WS_URL || 'wss://demo-stream.kalshi.co',
    
    // WebSocket Channels
    websocketChannels: {
      // Market Data
      orderbookUpdates: 'orderbook_updates',
      marketTicker: 'market_ticker',
      publicTrades: 'public_trades',
      marketCandlesticks: 'market_candlesticks',
      
      // User Data
      userFills: 'user_fills',
      marketPositions: 'market_positions',
      orderUpdates: 'order_updates',
      
      // System
      marketLifecycle: 'market_lifecycle',
      eventLifecycle: 'event_lifecycle',
      exchangeStatus: 'exchange_status',
      
      // Specialized
      multivariateLookups: 'multivariate_lookups',
      structuredTargets: 'structured_targets'
    },
    
    // REST API Endpoints
    apiEndpoints: {
      // API Keys
      apiKeys: '/trade-api/v2/api-keys',
      
      // Communications
      communications: '/trade-api/v2/communications',
      quotes: '/trade-api/v2/quotes',
      rfqs: '/trade-api/v2/rfqs',
      
      // Market Data
      events: '/trade-api/v2/events',
      markets: '/trade-api/v2/markets',
      trades: '/trade-api/v2/trades',
      orderBook: '/trade-api/v2/markets/{market_id}/order-book',
      series: '/trade-api/v2/series',
      candlesticks: '/trade-api/v2/markets/{market_id}/candlesticks',
      
      // Exchange Info
      announcements: '/trade-api/v2/exchange/announcements',
      schedule: '/trade-api/v2/exchange/schedule',
      status: '/trade-api/v2/exchange/status',
      userDataTimestamp: '/trade-api/v2/exchange/user-data-timestamp',
      
      // Milestones
      milestones: '/trade-api/v2/milestones',
      
      // Collections
      multivariateCollections: '/trade-api/v2/collections',
      multivariateLookupHistory: '/trade-api/v2/collections/{collection_id}/lookup-history',
      
      // Portfolio
      balance: '/trade-api/v2/portfolio/balance',
      fills: '/trade-api/v2/portfolio/fills',
      orderGroups: '/trade-api/v2/portfolio/order-groups',
      orders: '/trade-api/v2/portfolio/orders',
      positions: '/trade-api/v2/portfolio/positions',
      settlements: '/trade-api/v2/portfolio/settlements',
      restingOrderTotalValue: '/trade-api/v2/portfolio/resting-order-total-value',
      
      // Structured Targets
      structuredTargets: '/trade-api/v2/structured-targets'
    }
  },
  
  trading: {
    enabled: process.env.TRADING_ENABLED === 'true',
    maxPositionSize: parseInt(process.env.MAX_POSITION_SIZE) || 100,
    riskPercentage: parseFloat(process.env.RISK_PERCENTAGE) || 2,
    stopLossPercentage: parseFloat(process.env.STOP_LOSS_PERCENTAGE) || 5,
    takeProfitPercentage: parseFloat(process.env.TAKE_PROFIT_PERCENTAGE) || 10,
    
    // Strategy-specific settings
    strategies: {
      meanReversion: {
        lookbackPeriod: parseInt(process.env.MR_LOOKBACK_PERIOD) || 20,
        deviationThreshold: parseFloat(process.env.MR_DEVIATION_THRESHOLD) || 2.0,
        positionSize: parseInt(process.env.MR_POSITION_SIZE) || 10,
        maxPositions: parseInt(process.env.MR_MAX_POSITIONS) || 5,
        stopLoss: parseFloat(process.env.MR_STOP_LOSS) || 0.05,
        takeProfit: parseFloat(process.env.MR_TAKE_PROFIT) || 0.10
      },
      volatility: {
        positionSize: parseInt(process.env.VOL_POSITION_SIZE) || 100,
        maxPositions: parseInt(process.env.VOL_MAX_POSITIONS) || 10,
        stopLoss: parseFloat(process.env.VOL_STOP_LOSS) || 0.03,
        takeProfit: parseFloat(process.env.VOL_TAKE_PROFIT) || 0.08,
        volatilityThreshold: parseFloat(process.env.VOL_THRESHOLD) || 0.15,
        priceSwingThreshold: parseFloat(process.env.VOL_PRICE_SWING) || 0.05
      }
    }
  },
  
  websocket: {
    // Connection settings
    reconnectAttempts: parseInt(process.env.WS_RECONNECT_ATTEMPTS) || 5,
    reconnectDelay: parseInt(process.env.WS_RECONNECT_DELAY) || 1000,
    heartbeatInterval: parseInt(process.env.WS_HEARTBEAT_INTERVAL) || 30000,
    connectionTimeout: parseInt(process.env.WS_CONNECTION_TIMEOUT) || 10000,
    
    // Subscription settings
    autoSubscribe: process.env.WS_AUTO_SUBSCRIBE === 'true',
    defaultChannels: process.env.WS_DEFAULT_CHANNELS ? 
      process.env.WS_DEFAULT_CHANNELS.split(',') : 
      ['market_ticker', 'orderbook_updates', 'public_trades']
  },
  
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || './logs/trading-bot.log',
    maxSize: parseInt(process.env.LOG_MAX_SIZE) || 5242880, // 5MB
    maxFiles: parseInt(process.env.LOG_MAX_FILES) || 5
  },
  
  database: {
    url: process.env.DATABASE_URL || 'sqlite://./trades.db',
    enabled: process.env.DATABASE_ENABLED === 'true'
  },
  
  monitoring: {
    healthCheckInterval: parseInt(process.env.HEALTH_CHECK_INTERVAL) || 60000, // 1 minute
    performanceReportInterval: parseInt(process.env.PERFORMANCE_REPORT_INTERVAL) || 300000, // 5 minutes
    metricsRetention: parseInt(process.env.METRICS_RETENTION) || 86400000 // 24 hours
  }
};

export default config;
