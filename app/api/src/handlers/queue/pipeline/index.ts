import { PipelineHandler } from "./handler.js";

const handler = new PipelineHandler();

export const pipelineHandler = handler.process.bind(handler);
