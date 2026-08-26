import { createApp } from './app.js';
import { config } from './config.js';

const app = await createApp();
app.listen(config.port, () => console.log('Backend listening on port ' + config.port + ' — GraphQL at /graphql'));
