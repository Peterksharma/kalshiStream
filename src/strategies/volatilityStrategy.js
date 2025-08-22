import { BaseStrategy } from './baseStrategy.js';
import logger from '../utils/logger.js';

/**
 * Volatility-Based Trading Strategy
 * Exploits high volatility regimes and price swings for profit
 * Based on market analysis showing volatility as the most profitable strategy
 */
class VolatilityStrategy extends BaseStrategy {
  constructor(config, capitalChecker = null) {
    // Create a mock API and WebSocket for the base strategy if not provided
    const mockApi = { 
      getPortfolioPositions: async () => ({ positions: [] }),
      getOrders: async () => ({ orders: [] })
    };
    const mockWebSocket = { 
      disconnect: () => {},
      onMessage: () => {},
      on: () => {}
    };
    
    super('VolatilityStrategy', mockApi, mockWebSocket);
    
    // Store capital checker function
    this.getCapital = capitalChecker || (() => 10000);
    
    // Strategy configuration
    this.volatilityThreshold = 0.1; // Minimum volatility to trade
    this.priceSwingThreshold = 0.03; // 5% price swing threshold
    this.volatilityLookback = 14; // Data points for volatility calculation
    this.positionSize = config.trading.strategies?.volatility?.positionSize || 50;
    this.maxPositions = config.trading.strategies?.volatility?.maxPositions || 5;
    this.stopLoss = config.trading.strategies?.volatility?.stopLoss || 0.03; // 3% stop loss
    this.takeProfit = config.trading.strategies?.volatility?.takeProfit || 0.06; // 8% take profit
    
    // Volatility-specific settings
    this.volatilityRegimes = {
      low: { threshold: 0.1, multiplier: 0.5 },
      medium: { threshold: 0.3, multiplier: 1.0 },
      high: { threshold: 0.5, multiplier: 1.5 },
      extreme: { threshold: 1.0, multiplier: 2.0 }
    };
    
    // Market data tracking
    this.marketData = new Map(); // marketId -> volatility data
    this.volatilitySignals = new Map(); // marketId -> signal details
    
    // Performance tracking
    this.volatilityTrades = 0;
    this.volatilityWins = 0;
    this.volatilityProfit = 0;
    
    // Daily trading limits
    this.dailyTradeLimit = 20; // Maximum trades per day
    this.dailyTrades = 0;
    this.lastTradeDate = null;
    
    // Ensure positions map is always defined
    if (!this.positions) {
      this.positions = new Map();
    }
    
    // Ensure orders map is always defined
    if (!this.orders) {
      this.orders = new Map();
    }
    
    // Override any methods that might not be implemented in the base strategy
    if (!this.startTrading) {
      this.startTrading = () => {
        logger.info('Volatility strategy trading started');
      };
    }
    
    if (!this.cancelAllOrders) {
      this.cancelAllOrders = async () => {
        logger.info('No orders to cancel in volatility strategy');
        return true;
      };
    }
    
    if (!this.setupWebSocketHandlers) {
      this.setupWebSocketHandlers = () => {
        logger.info('WebSocket handlers setup for volatility strategy');
      };
    }
    
    logger.info('Volatility Strategy initialized', {
      volatilityThreshold: this.volatilityThreshold,
      priceSwingThreshold: this.priceSwingThreshold,
      positionSize: this.positionSize,
      maxPositions: this.maxPositions
    });
  }

  /**
   * Process incoming ticker data for volatility analysis
   */
  processTickerData(tickerData) {
    try {
      const { marketId, marketTicker, price, yesBid, yesAsk } = tickerData;
      
      logger.info('Volatility Strategy processing ticker data', { 
        marketId, 
        marketTicker, 
        price,
        yesBid,
        yesAsk
      });
      
      if (!price || !yesBid || !yesAsk) {
        logger.warn('Invalid ticker data received', { tickerData });
        return;
      }
      
      // Initialize market data collection
      if (!this.marketData.has(marketId)) {
        this.marketData.set(marketId, {
          ticker: marketTicker,
          prices: [],
          bids: [],
          asks: [],
          timestamps: [],
          volatility: 0,
          volatilityRegime: 'low',
          lastSignal: null
        });
      }
      
      const market = this.marketData.get(marketId);
      
      // Add new data point
      market.prices.push(parseFloat(price));
      market.bids.push(parseFloat(yesBid));
      market.asks.push(parseFloat(yesAsk));
      market.timestamps.push(Date.now());
      
      // Keep only recent data points
      if (market.prices.length > this.volatilityLookback) {
        market.prices.shift();
        market.bids.shift();
        market.asks.shift();
        market.timestamps.shift();
      }
      
      // Calculate volatility when we have enough data
      if (market.prices.length >= this.volatilityLookback) {
        this.calculateVolatility(marketId);
        this.generateVolatilitySignals(marketId, market);
      }
      
    } catch (error) {
      logger.error('Error processing ticker data in volatility strategy', { error: error.message });
    }
  }

  /**
   * Get volatility regime based on volatility level
   */
  getVolatilityRegime(volatility) {
    for (const [regimeName, regimeData] of Object.entries(this.volatilityRegimes)) {
      if (volatility >= regimeData.threshold) {
        return regimeName;
      }
    }
    return 'low';
  }

  /**
   * Calculate volatility metrics for a market
   */
  calculateVolatility(marketId) {
    const market = this.marketData.get(marketId);
    if (!market || market.prices.length < this.volatilityLookback) return;
    
    try {
      // Calculate price returns
      const returns = [];
      for (let i = 1; i < market.prices.length; i++) {
        const returnValue = (market.prices[i] - market.prices[i-1]) / market.prices[i-1];
        returns.push(returnValue);
      }
      
      // Calculate realized volatility (annualized)
      const meanReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
      const returnVariance = returns.reduce((sum, r) => sum + Math.pow(r - meanReturn, 2), 0) / returns.length;
      const returnStdDev = Math.sqrt(returnVariance);
      
      // Annualize volatility (assuming minute data)
      const realizedVol = returnStdDev * Math.sqrt(252 * 24 * 60);
      
      // Classify volatility regime
      let regime = 'low';
      for (const [regimeName, regimeData] of Object.entries(this.volatilityRegimes)) {
        if (realizedVol >= regimeData.threshold) {
          regime = regimeName;
        }
      }
      
      // Update market data
      market.volatility = realizedVol;
      market.volatilityRegime = regime;
      
      // Log significant volatility changes
      if (regime === 'high' || regime === 'extreme') {
        logger.info('High volatility detected', {
          marketId,
          ticker: market.ticker,
          volatility: realizedVol.toFixed(4),
          regime,
          timestamp: new Date().toISOString()
        });
      }
      
    } catch (error) {
      logger.error('Error calculating volatility', { error: error.message, marketId });
    }
  }

  /**
   * Check if market is healthy for trading
   */
  isMarketHealthy(market) {
    if (!market.asks.length || !market.bids.length) return false;
    
    const latestAsk = market.asks[market.asks.length - 1];
    const latestBid = market.bids[market.bids.length - 1];
    const spread = latestAsk - latestBid;
    const midPrice = (latestAsk + latestBid) / 2;
    const spreadPercent = spread / midPrice;
    
    // Avoid markets with excessive spreads (>5%)
    return spreadPercent <= 0.05;
  }

  /**
   * Generate volatility signals based on market conditions
   */
  generateVolatilitySignals(marketId, market) {
    try {
      if (market.prices.length < this.volatilityLookback) {
        return null; // Need more data
      }
      
      // Check if we're in a cooldown period for this market
      if (market.lastSignal && (Date.now() - market.lastSignal.getTime()) < 30000) {
        return null; // 30 second cooldown between signals
      }
      
      const currentPrice = market.prices[market.prices.length - 1];
      const currentBid = market.bids[market.bids.length - 1];
      const currentAsk = market.asks[market.asks.length - 1];
      
      // Use already calculated volatility from calculateVolatility method
      const volatility = market.volatility;
      const volatilityRegime = market.volatilityRegime;
      const regimeMultiplier = this.volatilityRegimes[volatilityRegime].multiplier;
      
      // Only trade if volatility is above threshold
      if (volatility < this.volatilityThreshold) {
        return null;
      }
      
      // Calculate price swing
      const priceSwing = Math.abs(currentPrice - market.prices[0]) / market.prices[0];
      
      // Only generate signals for significant price movements
      if (priceSwing < this.priceSwingThreshold) {
        return null;
      }
      
      // Check if we already have a position in this market
      if (this.positions.has(marketId)) {
        return null; // Don't double down
      }
      
      // Check if market is healthy for trading
      if (!this.isMarketHealthy(market)) {
        logger.debug('Market not healthy for trading', { marketId, spread: market.asks[market.asks.length - 1] - market.bids[market.bids.length - 1] });
        return null;
      }
      
      let signal = null;
      
      if (volatilityRegime === 'high' || volatilityRegime === 'extreme') {
        // High volatility - look for breakout opportunities
        signal = this.generateBreakoutSignal(marketId, market, currentPrice, currentBid, currentAsk, regimeMultiplier);
      } else if (volatilityRegime === 'medium') {
        // Medium volatility - look for swing trading opportunities
        signal = this.generateSwingSignal(marketId, market, currentPrice, currentBid, currentAsk, regimeMultiplier);
      }
      
      if (signal) {
        // Store signal for execution
        this.volatilitySignals.set(marketId, signal);
        market.lastSignal = new Date(); // Set cooldown timer
        
        // Log the signal
        logger.info('Volatility signal generated', {
          marketId,
          ticker: market.ticker,
          signal: signal.action,
          volatility: volatility.toFixed(4),
          regime: volatilityRegime,
          priceSwing: (priceSwing * 100).toFixed(2) + '%',
          reasoning: signal.reasoning
        });
        
        return signal;
      }
      
    } catch (error) {
      logger.error('Error generating volatility signals', { error: error.message, marketId });
    }
    
    return null;
  }

  /**
   * Get momentum confirmation for stronger signals
   */
  getMomentumConfirmation(prices) {
    if (prices.length < 6) return false;
    
    const recent = prices.slice(-3);
    const older = prices.slice(-6, -3);
    
    const recentAvg = recent.reduce((a, b) => a + b) / recent.length;
    const olderAvg = older.reduce((a, b) => a + b) / older.length;
    
    const momentum = (recentAvg - olderAvg) / olderAvg;
    return Math.abs(momentum) > 0.01; // 1% momentum threshold
  }

  /**
   * Generate breakout signal for high volatility
   * Note: We use price momentum and volatility regime for signal generation
   * rather than volume confirmation, as volume data is not available in this context.
   * The strategy relies on strong price movements (5%+) in high volatility environments
   * as a proxy for significant market interest.
   */
  generateBreakoutSignal(marketId, market, currentPrice, currentBid, currentAsk, regimeMultiplier) {
    const recentPrices = market.prices.slice(-5);
    const priceChange = (currentPrice - recentPrices[0]) / recentPrices[0];
    const priceChangePercent = priceChange * 100;
    
    // Require stronger confirmation for breakouts
    const minBreakoutPercent = 5; // 5% minimum breakout
    
    // Determine breakout direction
    let action = null;
    let reasoning = '';
    
    if (priceChangePercent > minBreakoutPercent) {
      // Strong upward breakout - check momentum confirmation
      if (this.getMomentumConfirmation(market.prices)) {
        action = 'BUY';
        reasoning = `Strong upward breakout: +${priceChangePercent.toFixed(2)}% with momentum confirmation in high volatility (${market.volatilityRegime})`;
      }
    } else if (priceChangePercent < -minBreakoutPercent) {
      // Strong downward breakout - check momentum confirmation
      if (this.getMomentumConfirmation(market.prices)) {
        action = 'SELL';
        reasoning = `Strong downward breakout: ${priceChangePercent.toFixed(2)}% with momentum confirmation in high volatility (${market.volatilityRegime})`;
      }
    }
    
    if (action) {
      return {
        marketId,
        marketTicker: market.ticker,
        action,
        price: currentPrice,
        yesBid: currentBid,
        yesAsk: currentAsk,
        reasoning,
        strategy: 'Volatility Breakout',
        volatility: market.volatility,
        regime: market.volatilityRegime,
        regimeMultiplier,
        timestamp: new Date()
      };
    }
    
    return null;
  }

  /**
   * Generate swing signal for medium volatility
   * Uses statistical deviation from mean price to identify potential reversal points.
   * Requires 2+ standard deviations for signal generation to reduce false positives.
   */
  generateSwingSignal(marketId, market, currentPrice, currentBid, currentAsk, regimeMultiplier) {
    const prices = market.prices;
    const mean = prices.reduce((sum, p) => sum + p, 0) / prices.length;
    const stdDev = Math.sqrt(
      prices.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / prices.length
    );
    
    // Check if price is at extreme levels - require stronger confirmation
    const deviation = Math.abs(currentPrice - mean) / stdDev;
    const minDeviation = 2.0; // 2 standard deviations for stronger signals
    
    if (deviation > minDeviation) {
      // Price is at extreme level - potential reversal
      const action = currentPrice > mean ? 'SELL' : 'BUY';
      const reasoning = `Strong price swing: ${currentPrice > mean ? 'above' : 'below'} mean by ${deviation.toFixed(2)} std dev in ${market.volatilityRegime} volatility`;
      
      return {
        marketId,
        marketTicker: market.ticker,
        action,
        price: currentPrice,
        yesBid: currentBid,
        yesAsk: currentAsk,
        reasoning,
        strategy: 'Volatility Swing',
        volatility: market.volatility,
        regime: market.volatilityRegime,
        regimeMultiplier,
        deviation,
        timestamp: new Date()
      };
    }
    
    return null;
  }

  /**
   * Execute a volatility-based trade
   */
  executeVolatilityTrade(signal) {
    try {
      // Check daily trade limit first
      const today = new Date().toDateString();
      if (this.lastTradeDate !== today) {
        this.dailyTrades = 0;
        this.lastTradeDate = today;
      }
      
      if (this.dailyTrades >= this.dailyTradeLimit) {
        logger.warn('Daily trade limit reached', { dailyTrades: this.dailyTrades });
        return false;
      }
      
      const { marketId, action, price, yesBid, yesAsk, reasoning, strategy, regimeMultiplier } = signal;
      
      // Check position limits
      if (this.positions.size >= this.maxPositions) {
        logger.warn('Maximum positions reached, cannot execute volatility trade', { marketId });
        return false;
      }
      
      // More conservative position sizing based on volatility regime
      let adjustedPositionSize = this.positionSize;
      
      // Reduce position size for extreme volatility to manage risk
      if (signal.regime === 'extreme') {
        adjustedPositionSize = this.positionSize * 0.75; // 25% smaller for extreme volatility
      } else if (signal.regime === 'high') {
        adjustedPositionSize = this.positionSize * 0.9; // 10% smaller for high volatility
      }
      
      // Check capital availability
      if (this.getCapital() < adjustedPositionSize) {
        logger.warn('Insufficient capital for volatility trade', { 
          marketId, 
          required: adjustedPositionSize, 
          available: this.getCapital() 
        });
        return false;
      }
      
      // Execute the trade
      if (action === 'BUY') {
        const position = {
          side: 'LONG',
          entryPrice: yesAsk, // Use ask price for buy
          entryTime: new Date(),
          quantity: adjustedPositionSize,
          marketId,
          marketTicker: signal.marketTicker,
          strategy: 'Volatility',
          stopLoss: yesAsk * (1 - this.stopLoss),
          takeProfit: yesAsk * (1 + this.takeProfit),
          volatility: signal.volatility,
          regime: signal.regime
        };
        
        this.positions.set(marketId, position);
        this.volatilityTrades++;
        this.dailyTrades++;
        
        logger.info('Volatility BUY executed', {
          marketId,
          ticker: signal.marketTicker,
          price: yesAsk,
          positionSize: adjustedPositionSize,
          reasoning,
          volatility: signal.volatility,
          regime: signal.regime
        });
        
        return true;
        
      } else if (action === 'SELL') {
        const position = {
          side: 'SHORT',
          entryPrice: yesBid, // Use bid price for sell
          entryTime: new Date(),
          quantity: adjustedPositionSize,
          marketId,
          marketTicker: signal.marketTicker,
          strategy: 'Volatility',
          stopLoss: yesBid * (1 + this.stopLoss),
          takeProfit: yesBid * (1 - this.takeProfit),
          volatility: signal.volatility,
          regime: signal.regime
        };
        
        this.positions.set(marketId, position);
        this.volatilityTrades++;
        this.dailyTrades++;
        
        logger.info('Volatility SELL executed', {
          marketId,
          ticker: signal.marketTicker,
          price: yesBid,
          positionSize: adjustedPositionSize,
          reasoning,
          volatility: signal.volatility,
          regime: signal.regime
        });
        
        return true;
      }
      
    } catch (error) {
      logger.error('Error executing volatility trade', { error: error.message, signal });
      return false;
    }
    
    return false;
  }

  /**
   * Check for exit conditions on existing positions
   */
  checkExitConditions(marketId, currentPrice) {
    const position = this.positions.get(marketId);
    if (!position || position.strategy !== 'Volatility') return null;
    
    try {
      let exitAction = null;
      let exitReason = '';
      
      // Time-based exit: close positions that have been open too long
      const positionAge = Date.now() - position.entryTime.getTime();
      const maxPositionAge = 5 * 60 * 1000; // 5 minutes max
      
      if (positionAge > maxPositionAge) {
        exitAction = position.side === 'LONG' ? 'SELL' : 'BUY';
        exitReason = 'Time-based exit (5 min max)';
      }
      
      if (position.side === 'LONG') {
        // Check stop loss
        if (currentPrice <= position.stopLoss) {
          exitAction = 'SELL';
          exitReason = 'Stop loss triggered';
        }
        // Check take profit
        else if (currentPrice >= position.takeProfit) {
          exitAction = 'SELL';
          exitReason = 'Take profit reached';
        }
        // Trailing stop loss for long positions
        else if (currentPrice > position.entryPrice * 1.02) { // 2% profit
          const newStopLoss = currentPrice * 0.98; // 2% below current price
          if (newStopLoss > position.stopLoss) {
            position.stopLoss = newStopLoss;
            logger.info('Updated trailing stop loss for long position', {
              marketId,
              newStopLoss: newStopLoss.toFixed(2)
            });
          }
        }
      } else if (position.side === 'SHORT') {
        // Check stop loss
        if (currentPrice >= position.stopLoss) {
          exitAction = 'BUY';
          exitReason = 'Stop loss triggered';
        }
        // Check take profit
        else if (currentPrice <= position.takeProfit) {
          exitAction = 'BUY';
          exitReason = 'Take profit reached';
        }
        // Trailing stop loss for short positions
        else if (currentPrice < position.entryPrice * 0.98) { // 2% profit
          const newStopLoss = currentPrice * 1.02; // 2% above current price
          if (newStopLoss < position.stopLoss) {
            position.stopLoss = newStopLoss;
            logger.info('Updated trailing stop loss for short position', {
              marketId,
              newStopLoss: newStopLoss.toFixed(2)
            });
          }
        }
      }
      
      if (exitAction) {
        // Calculate P&L
        const pnl = this.calculatePnL(position, currentPrice);
        
        // Update statistics
        if (pnl > 0) {
          this.volatilityWins++;
        }
        this.volatilityProfit += pnl;
        
        // Remove position
        this.positions.delete(marketId);
        
        logger.info('Volatility position closed', {
          marketId,
          ticker: position.marketTicker,
          action: exitAction,
          price: currentPrice,
          pnl: pnl.toFixed(2),
          reason: exitReason,
          duration: Math.round(positionAge / 1000) + 's'
        });
        
        return {
          action: exitAction,
          price: currentPrice,
          reason: exitReason,
          pnl,
          position
        };
      }
      
    } catch (error) {
      logger.error('Error checking exit conditions', { error: error.message, marketId });
    }
    
    return null;
  }

  /**
   * Calculate P&L for a position
   */
  calculatePnL(position, currentPrice) {
    try {
      if (position.side === 'LONG') {
        return (currentPrice - position.entryPrice) / position.entryPrice * position.quantity;
      } else if (position.side === 'SHORT') {
        return (position.entryPrice - currentPrice) / position.entryPrice * position.quantity;
      }
    } catch (error) {
      logger.error('Error calculating P&L', { error: error.message, position });
    }
    return 0;
  }

  /**
   * Get strategy performance statistics
   */
  getPerformanceStats() {
    return {
      totalTrades: this.volatilityTrades,
      winningTrades: this.volatilityWins,
      winRate: this.volatilityTrades > 0 ? (this.volatilityWins / this.volatilityTrades * 100).toFixed(2) : '0.00',
      totalProfit: this.volatilityProfit.toFixed(2),
      activePositions: this.positions.size,
      strategy: 'Volatility'
    };
  }

  /**
   * Get available capital (override from base strategy)
   */
  getAvailableCapital() {
    // For paper trading, return a reasonable amount
    // In production, this would integrate with your capital management system
    return 10000; // Placeholder - replace with actual capital
  }

  /**
   * Reset strategy (for testing)
   */
  reset() {
    this.marketData.clear();
    this.volatilitySignals.clear();
    this.positions.clear();
    this.volatilityTrades = 0;
    this.volatilityWins = 0;
    this.volatilityProfit = 0;
    logger.info('Volatility strategy reset');
  }
}

export default VolatilityStrategy;
