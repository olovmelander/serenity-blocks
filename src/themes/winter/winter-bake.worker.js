/**
 * Web Worker entry for Winter's bake (winter-bakes.js). Pure math only: the bake module imports
 * no three.
 */
import { serveBakes } from '../shared/bake-worker-host.js';
import { bakeMoonFace } from './winter-moon.js';

serveBakes({ moon: bakeMoonFace });
