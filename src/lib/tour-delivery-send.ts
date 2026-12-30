import { saveStopDelivered as sendStopDelivered } from "@/app/driver/actions"
import { shareDeliverySaves } from "./tour-send.ts"

export const saveStopDelivered = shareDeliverySaves(sendStopDelivered)
