import { BaseStrategy } from './baseStrategy.js';
import logger from '../utils/logger.js';

/**
 * Football-Focused Mean Reversion Trading Strategy
 * Designed specifically for pro football markets on Kalshi
 */
class FootballMeanReversionStrategy extends BaseStrategy {
  constructor(config) {
    super(config);
    
    // Strategy configuration
    this.lookbackPeriod = config.trading.strategies.meanReversion.lookbackPeriod || 20;
    this.deviationThreshold = config.trading.strategies.meanReversion.deviationThreshold || 2.0;
    this.positionSize = config.trading.strategies.meanReversion.positionSize || 10;
    this.maxPositions = config.trading.strategies.meanReversion.maxPositions || 5;
    this.stopLoss = config.trading.strategies.meanReversion.stopLoss || 0.05;
    this.takeProfit = config.trading.strategies.meanReversion.takeProfit || 0.10;
    
    // Enhanced risk management
    this.dailyTradeLimit = config.trading.strategies.meanReversion.dailyTradeLimit || 15;
    this.dailyLossLimit = config.trading.strategies.meanReversion.dailyLossLimit || 0.05; // 5% daily loss limit
    this.maxDrawdown = config.trading.strategies.meanReversion.maxDrawdown || 0.15; // 15% max drawdown
    this.trailingStop = config.trading.strategies.meanReversion.trailingStop || 0.03; // 3% trailing stop
    this.cooldownPeriod = config.trading.strategies.meanReversion.cooldownPeriod || 60000; // 1 minute cooldown
    
    // Football-specific settings
    this.footballKeywords = [
      'NFL', 'NFLGAME', 'NFLWINS', 'NFLPLAYOFF', 'NFLMVP', 'NFLAFCCHAMP', 'NFLNFCCHAMP',
      'SUPERBOWL', 'PLAYOFF', 'CHAMPIONSHIP', 'AFC', 'NFC', 'DIVISION', 'WILDCARD'
    ];
    
    // Market data storage
    this.marketData = new Map(); // marketId -> price history
    this.activePositions = new Map(); // marketId -> position details
    this.paperTrading = true; // Set to false for real trading
    
    // Enhanced performance tracking
    this.totalTrades = 0;
    this.winningTrades = 0;
    this.totalProfit = 0;
    this.peakValue = 0;
    this.currentDrawdown = 0;
    this.maxDrawdownReached = 0;
    
    // Daily limits tracking
    this.dailyTrades = 0;
    this.dailyPnL = 0;
    this.lastTradeDate = null;
    
    // Cooldown tracking
    this.marketCooldowns = new Map(); // marketId -> last trade time
    
    logger.info('Football Mean Reversion Strategy initialized', {
      lookbackPeriod: this.lookbackPeriod,
      deviationThreshold: this.deviationThreshold,
      dailyTradeLimit: this.dailyTradeLimit,
      dailyLossLimit: this.dailyLossLimit,
      paperTrading: this.paperTrading
    });
  }

  /**
   * Check if a market is football-related
   */
  isFootballMarket(marketTicker, marketTitle) {
    const text = `${marketTicker} ${marketTitle}`.toUpperCase();
    return this.footballKeywords.some(keyword => text.includes(keyword));
  }

  /**
   * Calculate mean reversion signals
   */
  calculateSignals(marketId, currentPrice, yesBid, yesAsk) {
    if (!this.marketData.has(marketId)) {
      this.marketData.set(marketId, []);
    }
    
    const priceHistory = this.marketData.get(marketId);
    priceHistory.push(currentPrice);
    
    // Keep only recent prices
    if (priceHistory.length > this.lookbackPeriod) {
      priceHistory.shift();
    }
    
    // Need enough data for analysis
    if (priceHistory.length < this.lookbackPeriod / 2) {
      return null;
    }
    
    // Calculate statistics
    const mean = priceHistory.reduce((sum, price) => sum + price, 0) / priceHistory.length;
    const variance = priceHistory.reduce((sum, price) => sum + Math.pow(price - mean, 2), 0) / priceHistory.length;
    const stdDev = Math.sqrt(variance);
    
    // Calculate z-score (how many standard deviations from mean)
    const zScore = (currentPrice - mean) / stdDev;
    
    // Calculate spread
    const spread = yesAsk - yesBid;
    const spreadPercent = spread / currentPrice;
    
    return {
      mean,
      stdDev,
      zScore,
      spread,
      spreadPercent,
      priceHistory: [...priceHistory]
    };
  }

  /**
   * Generate trading signals with enhanced quality filters
   */
  generateSignals(marketId, marketTicker, marketTitle, tickerData) {
    // Only trade football markets or test markets
    if (!this.shouldTradeMarket(marketId, marketTicker, marketTitle)) {
      return null;
    }
    
    const { price, yesBid, yesAsk } = tickerData;
    const signals = this.calculateSignals(marketId, price, yesBid, yesAsk);
    
    if (!signals) {
      return null;
    }
    
    const { zScore, spreadPercent, mean, stdDev } = signals;
    
    // Check risk management limits first
    if (!this.checkRiskLimits()) {
      return null;
    }
    
    // Check cooldown period
    if (this.isInCooldown(marketId)) {
      return null;
    }
    
    // Check if market is liquid enough
    if (!this.isMarketLiquid(signals)) {
      return null;
    }
    
    // Trading logic with enhanced filters
    let action = null;
    let reason = '';
    
    // Strong buy signal: price significantly below mean with multiple confirmations
    if (zScore < -this.deviationThreshold && 
        spreadPercent < 0.10 && 
        this.hasVolumeConfirmation(marketId) &&
        !this.activePositions.has(marketId)) {
      action = 'BUY';
      reason = `Strong mean reversion BUY: Price $${price} is ${Math.abs(zScore).toFixed(2)} std dev below mean $${mean.toFixed(2)} (z-score: ${zScore.toFixed(2)})`;
    }
    // Strong sell signal: price significantly above mean with multiple confirmations
    else if (zScore > this.deviationThreshold && 
             spreadPercent < 0.10 && 
             this.hasVolumeConfirmation(marketId) &&
             !this.activePositions.has(marketId)) {
      action = 'SELL';
      reason = `Strong mean reversion SELL: Price $${price} is ${zScore.toFixed(2)} std dev above mean $${mean.toFixed(2)} (z-score: ${zScore.toFixed(2)})`;
    }
    // Take profit: close long position
    else if (this.activePositions.has(marketId) && this.activePositions.get(marketId).side === 'LONG') {
      const position = this.activePositions.get(marketId);
      if (price >= position.entryPrice * (1 + this.takeProfit)) {
        action = 'SELL';
        reason = `Take profit: Price $${price} vs entry $${position.entryPrice}`;
      }
    }
    // Stop loss: close long position
    else if (this.activePositions.has(marketId) && this.activePositions.get(marketId).side === 'LONG') {
      const position = this.activePositions.get(marketId);
      if (price <= position.entryPrice * (1 - this.stopLoss)) {
        action = 'SELL';
        reason = `Stop loss: Price $${price} vs entry $${position.entryPrice}`;
      }
    }
    
    if (action) {
      return {
        action,
        reason,
        marketId,
        marketTicker,
        price,
        yesBid,
        yesAsk,
        signals
      };
    }
    
    return null;
  }

  /**
   * Execute trading signal (paper trading mode)
   */
  executeSignal(signal) {
    if (!signal) return;
    
    const { action, reason, marketId, marketTicker, price } = signal;
    
    if (this.paperTrading) {
      // Paper trading - just log the action
      if (action === 'BUY') {
        if (this.activePositions.size < this.maxPositions) {
          const position = {
            side: 'LONG',
            entryPrice: price,
            entryTime: new Date(),
            quantity: this.positionSize,
            marketId,
            marketTicker,
            stopLoss: price * (1 - this.stopLoss),
            takeProfit: price * (1 + this.takeProfit),
            trailingStop: price * (1 - this.trailingStop)
          };
          
          this.activePositions.set(marketId, position);
          this.totalTrades++;
          this.dailyTrades++;
          
          // Set cooldown for this market
          this.marketCooldowns.set(marketId, Date.now());
          
          console.log(`🚀 [PAPER TRADE] BUY ${marketTicker} at $${price}`);
          console.log(`   Reason: ${reason}`);
          console.log(`   Position: ${this.activePositions.size}/${this.maxPositions}`);
          console.log(`   Total Trades: ${this.totalTrades}`);
          console.log(`   Stop Loss: $${position.stopLoss.toFixed(2)}`);
          console.log(`   Take Profit: $${position.takeProfit.toFixed(2)}`);
          console.log('');
          
          logger.info('Paper trade executed', { action, marketTicker, price, reason });
        } else {
          console.log(`⚠️  [PAPER TRADE] BUY signal for ${marketTicker} but max positions reached`);
          console.log('');
        }
      } else if (action === 'SELL') {
        const position = this.activePositions.get(marketId);
        if (position) {
          const profit = price - position.entryPrice;
          const profitPercent = (profit / position.entryPrice) * 100;
          
          this.totalProfit += profit;
          this.dailyPnL += profit;
          if (profit > 0) this.winningTrades++;
          
          // Update peak value and drawdown
          this.updatePerformanceMetrics(profit);
          
          console.log(`💰 [PAPER TRADE] SELL ${marketTicker} at $${price}`);
          console.log(`   Entry: $${position.entryPrice} | Profit: $${profit.toFixed(2)} (${profitPercent.toFixed(2)}%)`);
          console.log(`   Reason: ${reason}`);
          console.log(`   Total Profit: $${this.totalProfit.toFixed(2)}`);
          console.log(`   Win Rate: ${((this.winningTrades / this.totalTrades) * 100).toFixed(1)}%`);
          console.log('');
          
          this.activePositions.delete(marketId);
          logger.info('Paper trade closed', { action, marketTicker, price, profit, reason });
        }
      }
    } else {
      // Real trading would go here
      logger.warn('Real trading not implemented yet', { signal });
    }
  }

  /**
   * Update performance metrics
   */
  updatePerformanceMetrics(profit) {
    // Update peak value
    if (this.totalProfit > this.peakValue) {
      this.peakValue = this.totalProfit;
    }
    
    // Calculate current drawdown
    if (this.peakValue > 0) {
      this.currentDrawdown = (this.peakValue - this.totalProfit) / this.peakValue;
      if (this.currentDrawdown > this.maxDrawdownReached) {
        this.maxDrawdownReached = this.currentDrawdown;
      }
    }
  }

  /**
   * Process incoming ticker data
   */
  processTickerData(tickerData) {
    try {
      const { marketId, marketTicker, price, yesBid, yesAsk } = tickerData;
      
      // Get market details
      let marketTitle = marketTicker;
      if (this.testMarkets && this.testMarkets.has(marketId)) {
        marketTitle = this.testMarkets.get(marketId).title;
      }
      
      // Log ticker data processing for monitoring
      if (Math.random() < 0.1) { // Log 10% of ticker updates to avoid spam
        console.log(`📊 Processing ticker: ${marketTicker} | Price: $${price} | Bid: $${yesBid} | Ask: $${yesAsk}`);
      }
      
      // Generate trading signals
      const signal = this.generateSignals(marketId, marketTicker, marketTitle, tickerData);
      
      // Execute signal if present
      if (signal) {
        this.executeSignal(signal);
      }
      
    } catch (error) {
      logger.error('Error processing ticker data', { error: error.message, tickerData });
    }
  }

  /**
   * Get strategy status
   */
  getStatus() {
    return {
      name: 'Football Mean Reversion Strategy',
      paperTrading: this.paperTrading,
      activePositions: this.activePositions.size,
      maxPositions: this.maxPositions,
      totalTrades: this.totalTrades,
      winningTrades: this.winningTrades,
      winRate: this.totalTrades > 0 ? (this.winningTrades / this.totalTrades) * 100 : 0,
      totalProfit: this.totalProfit,
      lookbackPeriod: this.lookbackPeriod,
      deviationThreshold: this.deviationThreshold,
      // Enhanced metrics
      dailyTrades: this.dailyTrades,
      dailyTradeLimit: this.dailyTradeLimit,
      dailyPnL: this.dailyPnL,
      peakValue: this.peakValue,
      currentDrawdown: this.currentDrawdown,
      maxDrawdownReached: this.maxDrawdownReached,
      // Risk management
      stopLoss: this.stopLoss,
      takeProfit: this.takeProfit,
      trailingStop: this.trailingStop,
      cooldownPeriod: this.cooldownPeriod
    };
  }

  /**
   * Add a test market for the strategy to monitor
   */
  addTestMarket(marketId, ticker, title) {
    if (!this.testMarkets) {
      this.testMarkets = new Map();
    }
    this.testMarkets.set(marketId, { ticker, title });
    logger.info('Added test market', { marketId, ticker, title });
  }

  /**
   * Check if a market should be traded (either football or test market)
   */
  shouldTradeMarket(marketId, marketTicker, marketTitle) {
    // If it's a test market, trade it
    if (this.testMarkets && this.testMarkets.has(marketId)) {
      return true;
    }
    
    // Check if it's a football market
    return this.isFootballMarket(marketTicker, marketTitle);
  }

  /**
   * Reset strategy (for testing)
   */
  reset() {
    this.marketData.clear();
    this.activePositions.clear();
    this.marketCooldowns.clear();
    this.totalTrades = 0;
    this.winningTrades = 0;
    this.totalProfit = 0;
    this.peakValue = 0;
    this.currentDrawdown = 0;
    this.maxDrawdownReached = 0;
    this.dailyTrades = 0;
    this.dailyPnL = 0;
    this.lastTradeDate = null;
    logger.info('Strategy reset');
  }

  /**
   * Calculate football-specific market context
   */
  calculateFootballContext(marketId, marketTicker) {
    return {
      gameTime: this.getGameTimeStatus(marketTicker),
      seasonPhase: this.getSeasonPhase(),
      marketType: this.classifyFootballMarket(marketTicker),
      timeToEvent: this.getTimeToEvent(marketTicker),
      marketVolatility: this.getMarketVolatility(marketId)
    };
  }

  /**
   * Get game time status for football markets
   */
  getGameTimeStatus(marketTicker) {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const hour = now.getHours();
    
    // NFL games typically on Sunday, Monday, Thursday
    if (dayOfWeek === 0 || dayOfWeek === 1 || dayOfWeek === 4) {
      if (hour >= 12 && hour <= 23) {
        return 'GAME_TIME';
      } else if (hour >= 9 && hour < 12) {
        return 'PRE_GAME';
      } else if (hour >= 0 && hour < 2) {
        return 'POST_GAME';
      }
    }
    
    return 'OFF_SEASON';
  }

  /**
   * Get current NFL season phase
   */
  getSeasonPhase() {
    const now = new Date();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    
    if (month >= 9 && month <= 12) {
      if (month === 9 && day < 15) return 'EARLY_SEASON';
      if (month === 12 && day > 15) return 'PLAYOFF_PUSH';
      return 'REGULAR_SEASON';
    } else if (month === 1) {
      if (day <= 15) return 'PLAYOFFS';
      if (day <= 31) return 'SUPER_BOWL';
    } else if (month >= 2 && month <= 8) {
      return 'OFF_SEASON';
    }
    
    return 'UNKNOWN';
  }

  /**
   * Classify football market type
   */
  classifyFootballMarket(marketTicker) {
    if (marketTicker.includes('GAME') || marketTicker.includes('SCORE')) {
      return 'GAME_OUTCOME';
    } else if (marketTicker.includes('WINS') || marketTicker.includes('RECORD')) {
      return 'SEASON_PERFORMANCE';
    } else if (marketTicker.includes('MVP') || marketTicker.includes('AWARD')) {
      return 'PLAYER_AWARDS';
    } else if (marketTicker.includes('PLAYOFF') || marketTicker.includes('CHAMP')) {
      return 'POST_SEASON';
    } else if (marketTicker.includes('DRAFT') || marketTicker.includes('TRADE')) {
      return 'TEAM_MANAGEMENT';
    }
    return 'OTHER';
  }

  /**
   * Get time to event for football markets
   */
  getTimeToEvent(marketTicker) {
    // This would integrate with actual event scheduling
    // For now, return a placeholder
    return 'UNKNOWN';
  }

  /**
   * Get market volatility for position sizing
   */
  getMarketVolatility(marketId) {
    if (!this.marketData.has(marketId)) return 'LOW';
    
    const prices = this.marketData.get(marketId);
    if (prices.length < 5) return 'LOW';
    
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push(Math.abs((prices[i] - prices[i-1]) / prices[i-1]));
    }
    
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    
    if (avgReturn > 0.05) return 'HIGH';
    if (avgReturn > 0.02) return 'MEDIUM';
    return 'LOW';
  }

  /**
   * Check risk management limits
   */
  checkRiskLimits() {
    // Check daily trade limit
    const today = new Date().toDateString();
    if (this.lastTradeDate !== today) {
      this.dailyTrades = 0;
      this.dailyPnL = 0;
      this.lastTradeDate = today;
    }
    
    if (this.dailyTrades >= this.dailyTradeLimit) {
      logger.info('Daily trade limit reached', { dailyTrades: this.dailyTrades });
      return false;
    }
    
    // Check daily loss limit
    if (this.dailyPnL < -(this.peakValue * this.dailyLossLimit)) {
      logger.warn('Daily loss limit reached', { dailyPnL: this.dailyPnL });
      return false;
    }
    
    // Check max drawdown
    if (this.currentDrawdown > this.maxDrawdown) {
      logger.warn('Max drawdown reached', { currentDrawdown: this.currentDrawdown });
      return false;
    }
    
    return true;
  }

  /**
   * Check if market is in cooldown period
   */
  isInCooldown(marketId) {
    if (!this.marketCooldowns.has(marketId)) return false;
    
    const lastTradeTime = this.marketCooldowns.get(marketId);
    const timeSinceLastTrade = Date.now() - lastTradeTime;
    
    return timeSinceLastTrade < this.cooldownPeriod;
  }

  /**
   * Check if market is liquid enough for trading
   */
  isMarketLiquid(signals) {
    const { spreadPercent, stdDev } = signals;
    
    // Avoid markets with excessive spreads
    if (spreadPercent > 0.15) return false;
    
    // Avoid markets with very low volatility (no movement)
    if (stdDev < 0.01) return false;
    
    return true;
  }

  /**
   * Check for volume confirmation (simplified proxy)
   */
  hasVolumeConfirmation(marketId) {
    if (!this.marketData.has(marketId)) return false;
    
    const prices = this.marketData.get(marketId);
    if (prices.length < 5) return false;
    
    // Simple volume proxy: check if price is moving
    const recentPrices = prices.slice(-3);
    const olderPrices = prices.slice(-6, -3);
    
    if (recentPrices.length < 3 || olderPrices.length < 3) return false;
    
    const recentAvg = recentPrices.reduce((a, b) => a + b) / recentPrices.length;
    const olderAvg = olderPrices.reduce((a, b) => a + b) / olderPrices.length;
    
    const priceChange = Math.abs(recentAvg - olderAvg) / olderAvg;
    
    // Require at least 1% price movement as volume proxy
    return priceChange > 0.01;
  }

  /**
   * Update trailing stops for active positions
   */
  updateTrailingStops(marketId, currentPrice) {
    const position = this.activePositions.get(marketId);
    if (!position || position.side !== 'LONG') return;
    
    if (currentPrice > position.entryPrice * 1.02) { // 2% profit
      const newStopLoss = currentPrice * (1 - this.trailingStop);
      if (newStopLoss > position.stopLoss) {
        position.stopLoss = newStopLoss;
        logger.info('Updated trailing stop loss', {
          marketId,
          newStopLoss: newStopLoss.toFixed(2)
        });
      }
    }
  }
}

export default FootballMeanReversionStrategy;
