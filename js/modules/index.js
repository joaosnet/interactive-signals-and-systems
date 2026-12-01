// Para adicionar um módulo: crie o arquivo com registerModule({...}), importe-o
// aqui, ponha o id dele em MODULE_ORDER (module-order.js), na posição em que deve
// aparecer, e o nome completo em js/catalog.js.
import './convolution.js';
import './dconv.js';
import './fourier.js';
import './ctft.js';
import './dtft.js';
import './dft.js';
import './laplace.js';
import './z.js';
import { setModuleOrder } from './registry.js';
import { MODULE_ORDER } from './module-order.js';

/** Ordem dos módulos no seletor e nos atalhos '[' e ']' (declarada em module-order.js). */
export { MODULE_ORDER };
setModuleOrder(MODULE_ORDER);

export * from './registry.js';
