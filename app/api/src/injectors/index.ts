import { providers } from "./providers.js";
import { repositories } from "./repositories.js";

export const inject = providers.merge(repositories);
