import { GameState } from "./GameState";
import { PerformanceMonitor } from "./PerformanceMonitor";
import { ISystem } from "../types/game.types";
import { PhysicsSystem } from "../systems/PhysicsSystem";
import { CollisionSystem } from "../systems/CollisionSystem";
import { FoodSystem } from "../systems/FoodSystem";
import { ScoreSystem } from "../systems/ScoreSystem";
import { BotSystem } from "../systems/BotSystem";
import { SpatialGrid } from "../systems/SpatialGrid";
import { InputHandler } from "../network/InputHandler";
import { GAME_CONFIG } from "../config/game.config";
import { PERFORMANCE_CONFIG } from "../config/performance.config";
import { logger } from "../utils/logger";

/**
 * Main game loop - coordinates all systems at fixed tick rate
 */
export class GameLoop {
  private gameState: GameState;
  private performanceMonitor: PerformanceMonitor;
  private spatialGrid: SpatialGrid;
  private inputHandler: InputHandler;
  private systems: ISystem[];

  private tickInterval: number;
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;
  private lastTickTime: number = 0;

  // Systems
  private physicsSystem: PhysicsSystem;
  private collisionSystem: CollisionSystem;
  private foodSystem: FoodSystem;
  private scoreSystem: ScoreSystem;
  private botSystem?: BotSystem;
  public onTick?: () => void;

  constructor(gameState: GameState, botTarget = 0) {
    this.gameState = gameState;
    this.performanceMonitor = new PerformanceMonitor();
    this.spatialGrid = new SpatialGrid();
    this.inputHandler = new InputHandler();

    this.tickInterval = GAME_CONFIG.TICK_INTERVAL;

    // Initialize systems
    this.physicsSystem = new PhysicsSystem();
    this.collisionSystem = new CollisionSystem(this.spatialGrid);
    this.foodSystem = new FoodSystem(this.spatialGrid);
    this.scoreSystem = new ScoreSystem();

    this.systems = [
      this.physicsSystem,
      this.collisionSystem,
      this.foodSystem,
      this.scoreSystem,
    ];
    if (botTarget > 0) {
      this.botSystem = new BotSystem(this.spatialGrid, botTarget);
      this.systems.unshift(this.botSystem);
    }

    logger.info("GameLoop initialized", {
      tickRate: GAME_CONFIG.TICK_RATE,
      tickInterval: this.tickInterval + "ms",
    });
  }

  /**
   * Start the game loop
   */
  start(): void {
    if (this.isRunning) {
      logger.warn("GameLoop already running");
      return;
    }

    this.isRunning = true;
    this.lastTickTime = performance.now();
    const pump = () => {
      if (!this.isRunning) return;
      const now = performance.now();
      // Discard excessive debt after stalls instead of teleporting through obstacles.
      this.lastTickTime = Math.max(
        this.lastTickTime,
        now - 5 * this.tickInterval,
      );
      while (now - this.lastTickTime >= this.tickInterval - 0.001) {
        this.tick();
        this.lastTickTime += this.tickInterval;
      }
      this.intervalId = setTimeout(
        pump,
        Math.max(1, this.tickInterval + this.lastTickTime - performance.now()),
      );
    };
    pump();

    logger.info("GameLoop started");
  }

  /**
   * Stop the game loop
   */
  stop(): void {
    if (!this.isRunning) {
      logger.warn("GameLoop not running");
      return;
    }

    if (this.intervalId) {
      clearTimeout(this.intervalId);
      this.intervalId = null;
    }

    this.isRunning = false;
    logger.info("GameLoop stopped");
  }

  /**
   * Main tick function - executes all systems
   */
  tick(): void {
    const tickStartTime = performance.now();
    const systemTimes = new Map<string, number>();

    const deltaTime = 1 / GAME_CONFIG.TICK_RATE;

    try {
      // PHASE 0: Process player inputs (Budget: 2ms)
      const inputStart = performance.now();
      this.inputHandler.processAllInputs(this.gameState);
      const inputDuration = performance.now() - inputStart;
      systemTimes.set("input", inputDuration);
      this.performanceMonitor.recordSystemTime("input", inputDuration);

      // Execute all systems in order
      for (const system of this.systems) {
        const systemStart = performance.now();

        system.update(deltaTime, this.gameState);

        const systemDuration = performance.now() - systemStart;
        systemTimes.set(system.name, systemDuration);
        this.performanceMonitor.recordSystemTime(system.name, systemDuration);

        // Check system budget
        const budget = (
          PERFORMANCE_CONFIG.SYSTEM_BUDGETS as Record<string, number>
        )[system.name.replace("System", "").toLowerCase()];
        if (budget && systemDuration > budget) {
          logger.warn(`System exceeded budget`, {
            system: system.name,
            time: systemDuration.toFixed(2) + "ms",
            budget: budget + "ms",
          });
        }
      }

      // Increment tick counter
      this.gameState.incrementTick();
      this.onTick?.();

      // Record tick performance
      const totalTickTime = performance.now() - tickStartTime;
      this.performanceMonitor.recordTick(
        this.gameState.currentTick,
        totalTickTime,
        systemTimes,
      );
    } catch (error) {
      logger.error("Error in game loop tick", error);
    }
  }

  /**
   * Get current game state
   */
  getGameState(): GameState {
    return this.gameState;
  }

  /**
   * Get performance monitor
   */
  getPerformanceMonitor(): PerformanceMonitor {
    return this.performanceMonitor;
  }

  /**
   * Get score system (for accessing leaderboard)
   */
  getScoreSystem(): ScoreSystem {
    return this.scoreSystem;
  }

  /**
   * Get spatial grid (for debugging)
   */
  getSpatialGrid(): SpatialGrid {
    return this.spatialGrid;
  }

  /**
   * Get input handler
   */
  getInputHandler(): InputHandler {
    return this.inputHandler;
  }

  /**
   * Get optional bot system
   */
  getBotSystem(): BotSystem | undefined {
    return this.botSystem;
  }

  /**
   * Check if game loop is running
   */
  isActive(): boolean {
    return this.isRunning;
  }
}
