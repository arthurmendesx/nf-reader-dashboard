import { AICategoryMapperProvider } from "../providers/aiCategoryMapper/index.js";
import { AIEmbeddingProvider } from "../providers/aiEmbedding/index.js";
import { AIKeyReaderProvider } from "../providers/aiKeyReader/index.js";
import { AIReceiptReaderProvider } from "../providers/aiReceiptReader/index.js";
import { AIProductClassifierProvider } from "../providers/aiProductClassifier/index.js";
import { AsyncProvider } from "../providers/async/index.js";
import { BrasilApiProvider } from "../providers/brasilApi/index.js";
import {
  InfosimplesProvider,
  InfosimplesReplayProvider,
} from "../providers/infosimples/index.js";
import { PanelProfileProvider } from "../providers/panelProfile/index.js";
import { VectorStoreProvider } from "../providers/vectorStore/index.js";

import { Injector } from "./factory.js";

export const providers = new Injector({
  AIKeyReaderProvider,

  AIReceiptReaderProvider,
  AIEmbeddingProvider,
  AIProductClassifierProvider,
  AICategoryMapperProvider,

  BrasilApiProvider,

  InfosimplesProvider,
  InfosimplesReplayProvider,

  PanelProfileProvider,

  VectorStoreProvider,

  AsyncProvider,
});
