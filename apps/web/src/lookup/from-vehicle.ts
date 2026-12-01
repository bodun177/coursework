import type { VehicleSelection } from '../api/catalog'
import type { LookupRequest } from '../api/lookup'

const MIN_PART_LENGTH = 2
/** Capacity and engine type ("1.9 TDI"): enough to check against pages, without trims. */
const ENGINE_WORDS = 2

/** The engine description is whatever follows "MAKE MODEL" in the catalog name. */
function engineDescription(selection: VehicleSelection): string {
  const { make, model, vehicle } = selection
  const prefix = `${make.name} ${model.name}`
  const rest = vehicle.name.startsWith(prefix) ? vehicle.name.slice(prefix.length) : vehicle.name
  return rest.trim().split(/\s+/).filter(Boolean).slice(0, ENGINE_WORDS).join(' ')
}

/** Builds the AI agent request from a catalog vehicle, or null while the part text is too short. */
export function requestFromVehicle(
  selection: VehicleSelection,
  part: string,
): LookupRequest | null {
  const text = part.trim()
  if (text.length < MIN_PART_LENGTH) return null

  const { make, model, vehicle } = selection
  const engine = engineDescription(selection)

  return {
    vehicle: {
      make: make.name,
      model: model.name,
      ...(engine === '' ? {} : { engine }),
      ...(vehicle.fuel === undefined ? {} : { fuel: vehicle.fuel }),
      ...(vehicle.powerKw === undefined ? {} : { powerKw: vehicle.powerKw }),
    },
    part: text,
    vehicleId: vehicle.id,
  }
}
