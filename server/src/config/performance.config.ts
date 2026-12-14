export const PERFORMANCE_CONFIG = {
  // Tick budget (60 Hz per tick)
  TICK_BUDGET_MS: 1000 / 60,

  // System budgets (in milliseconds)
  SYSTEM_BUDGETS: {
    input: 2,
    physics: 8,
    collision: 10,
    food: 2,
    score: 1,
    serialization: 5,
    network: 3,
    cleanup: 2,
  },

  // Spatial grid settings
  SPATIAL_GRID_CELL_SIZE: 200,

  // Performance monitoring
  SLOW_TICK_THRESHOLD: 1000 / 60,
  PERFORMANCE_LOG_INTERVAL: 300, // Log performance stats every 300 ticks (5 seconds)

  // Consecutive overruns
  MAX_CONSECUTIVE_SLOW_TICKS: 10, // Trigger warning after 10 slow ticks
} as const;
