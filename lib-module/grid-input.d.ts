import type { Shape } from '@kubohiroya/turbowarp-arrays/port';
import type { FunctionSource } from './function-port.js';
import { type GridRule, type GridSize } from './grid.js';
import type { ItemRule } from './input.js';
import { type Handwritten, type Program } from './ir.js';
import type { Lowered } from './lower.js';
/** What a block says about the steps, as numbers and text. */
export interface GridChoice {
    times: number;
    around: number;
    edge: string;
    /** Without it, all steps are done. */
    settle?: {
        back: string;
        within: number;
    };
}
export declare function readGrid({ times, around, edge, settle }: GridChoice, shape: Shape | undefined): {
    rule: GridRule;
    size: GridSize;
};
/** The block works in a grid only, where there are cells around the own one. */
export declare function checkNoNeighbor({ name }: FunctionSource, { neighbor }: {
    neighbor?: Lowered['neighbor'] | undefined;
}): void;
/** Steps need results that can be the items of the next step. */
export declare function checkStep({ name }: FunctionSource, program: Program | Handwritten, item: ItemRule): asserts program is Program;
/** An argument that is a whole number has to get one in every step, not only in the first. */
export declare function wholeSteps(program: Program, { rule, type }: ItemRule): Program;
