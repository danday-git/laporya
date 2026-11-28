import { takeCoverage } from 'node:v8';
// Nest's shutdown hooks terminate the test child after handling this signal.
process.on('SIGTERM', () => takeCoverage());
