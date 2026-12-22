import type { FulfillmentConfig } from "@/lib/fulfillment/config";

export function validateFulfillmentData(
  config: FulfillmentConfig,
  data: Record<string, unknown>,
) {
  for (const field of config.fields) {
    const value = Object.hasOwn(data, field.key) ? data[field.key] : undefined;

    if (value === undefined || value === null ||
        (typeof value === "string" && value.trim() === "")) {
      if (field.required) {
        throw new Error(`${field.label} is required.`);
      }
      continue;
    }

    if (typeof value !== "string") {
      throw new Error(`${field.label} must be text.`);
    }

    if (field.type === "number" &&
        (value !== value.trim() || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ||
         !Number.isFinite(Number(value)))) {
      throw new Error(`${field.label} must be a valid number.`);
    }

    if (field.type === "select" && !field.options?.includes(value)) {
      throw new Error(`${field.label} must be an available option.`);
    }
  }

  if (config.regionRequired) {
    const region = Object.hasOwn(data, "region") ? data.region : undefined;
    if (typeof region !== "string" || region.trim() === "") {
      throw new Error("Region is required.");
    }
  }
}
