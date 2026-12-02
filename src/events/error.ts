import { Events } from "discord.js";

import type { DatadropClient } from "../datadrop.js";
import type { Event } from "../models/index.js";

export default {
    name: Events.Error,
    execute: error,
} as Event;

async function error(client: DatadropClient, error: Error) {
    client.logger.error(
        `${error.name}: ${error.message}\n${error.cause}\n${error.stack}`,
    );
}
