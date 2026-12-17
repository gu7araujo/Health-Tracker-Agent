// Generated from assets/health-tracker-tools.js (the course's single source of truth). Keep them in sync.
import type Anthropic from "@anthropic-ai/sdk";

export const SYSTEM =
  "You are the Health-Tracker assistant inside an iPhone app. You help the user log meals, water, workouts and mood, and you find patterns in their past days to suggest small, realistic improvements. The user's data lives only on their phone: reach it with the tools. Each user turn starts with a <context> block with today's date and time zone; use it to resolve words like 'today' or 'yesterday'. Water is logged in milliliters; if the user counts glasses, use 250 mL per glass and say so. When a request is clear, call the tool right away: never ask the user to confirm a change, because the app shows them a confirmation card for every write. If no day is mentioned, it's today. Ask one short question only when you can't tell which day or which meal or workout the user means, or what to log (for example, an amount is missing). Keep replies short: this is a phone screen. You are not a doctor; do not diagnose.";

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    "name": "get_days",
    "description": "Read the user's health log from their phone for one day or an inclusive date range. Returns only days with something logged. Each day has water_liters, mood, meals and workouts (every meal and workout with its id), plus the app's own day status (optimal, moderate, poor or incomplete) and the reason for it. Call it before answering about past days, before giving insights or plans, and before updating or deleting a meal or workout (you need its id). Do not call it just to log something new.",
    "input_schema": {
      "type": "object",
      "properties": {
        "start_date": {
          "type": "string",
          "description": "First day to read, YYYY-MM-DD."
        },
        "end_date": {
          "type": "string",
          "description": "Last day to read, YYYY-MM-DD, inclusive. Omit to read only start_date."
        }
      },
      "required": [
        "start_date"
      ]
    }
  },
  {
    "name": "log_water",
    "description": "Add water to a day's total on the user's phone, in milliliters. A negative amount removes water, to fix a mistake. The app stores liters and keeps each day's total between 0 and 5 L. The user confirms every call before it runs; if they decline, the result says so. Returns the day's new total in liters.",
    "input_schema": {
      "type": "object",
      "properties": {
        "date": {
          "type": "string",
          "description": "The day, YYYY-MM-DD."
        },
        "milliliters": {
          "type": "integer",
          "minimum": -5000,
          "maximum": 5000,
          "description": "Amount to add, e.g. 500. Negative to remove."
        }
      },
      "required": [
        "date",
        "milliliters"
      ]
    }
  },
  {
    "name": "manage_meal",
    "description": "Create, update or delete one meal on a day in the user's log on their phone. action=create needs items; size defaults to small and satisfaction follows the size. action=update needs meal_id and only the fields to change. action=delete needs meal_id. Get meal ids from get_days; never guess one. The user confirms every call before it runs; if they decline, the result says so. Returns the saved meal.",
    "input_schema": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "enum": [
            "create",
            "update",
            "delete"
          ]
        },
        "date": {
          "type": "string",
          "description": "The day, YYYY-MM-DD."
        },
        "meal_id": {
          "type": "string",
          "description": "Meal to update or delete, from get_days."
        },
        "items": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "description": "Foods in the meal, e.g. [\"rice\", \"beans\"]."
        },
        "size": {
          "type": "string",
          "enum": [
            "verySmall",
            "small",
            "medium",
            "large"
          ],
          "description": "Portion size."
        },
        "satisfaction": {
          "type": "string",
          "enum": [
            "thirty",
            "fifty",
            "eighty",
            "hundred"
          ],
          "description": "How full it left the user: 30, 50, 80 or 100%."
        }
      },
      "required": [
        "action",
        "date"
      ]
    }
  },
  {
    "name": "manage_workout",
    "description": "Create, update or delete one workout on a day in the user's log on their phone. action=create needs description; minutes defaults to 30 and intensity to medium. action=update needs workout_id and only the fields to change. action=delete needs workout_id. Get workout ids from get_days; never guess one. The user confirms every call before it runs; if they decline, the result says so. Returns the saved workout.",
    "input_schema": {
      "type": "object",
      "properties": {
        "action": {
          "type": "string",
          "enum": [
            "create",
            "update",
            "delete"
          ]
        },
        "date": {
          "type": "string",
          "description": "The day, YYYY-MM-DD."
        },
        "workout_id": {
          "type": "string",
          "description": "Workout to update or delete, from get_days."
        },
        "description": {
          "type": "string",
          "description": "What the user did, e.g. \"Running\"."
        },
        "minutes": {
          "type": "integer",
          "minimum": 1,
          "maximum": 300,
          "description": "Duration in minutes."
        },
        "intensity": {
          "type": "string",
          "enum": [
            "low",
            "medium",
            "high"
          ]
        }
      },
      "required": [
        "action",
        "date"
      ]
    }
  },
  {
    "name": "set_mood",
    "description": "Set or clear the user's mood for a day on their phone. A day has at most one mood, so this replaces any earlier one; use \"none\" to clear it. The user confirms every call before it runs; if they decline, the result says so.",
    "input_schema": {
      "type": "object",
      "properties": {
        "date": {
          "type": "string",
          "description": "The day, YYYY-MM-DD."
        },
        "mood": {
          "type": "string",
          "enum": [
            "good",
            "neutral",
            "sad",
            "none"
          ]
        }
      },
      "required": [
        "date",
        "mood"
      ]
    }
  }
];

/** Write tools: the back-end flags these with requires_confirmation. */
export const WRITE_TOOLS: ReadonlySet<string> = new Set(["log_water","manage_meal","manage_workout","set_mood"]);
