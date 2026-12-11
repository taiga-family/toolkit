import {type TSESTree} from '@typescript-eslint/utils';
import ts from 'typescript';

import {type NodeMap} from './node-map';

export function getAliasedSymbolIfNeeded(
    checker: ts.TypeChecker,
    symbol: ts.Symbol,
): ts.Symbol {
    return (symbol.flags & ts.SymbolFlags.Alias) === 0
        ? symbol
        : checker.getAliasedSymbol(symbol);
}

export function getSymbolAtNode(
    node: TSESTree.Node,
    checker: ts.TypeChecker,
    esTreeNodeToTSNodeMap: NodeMap,
): ts.Symbol | null {
    const tsNode = esTreeNodeToTSNodeMap.get(node);

    return tsNode ? (checker.getSymbolAtLocation(tsNode) ?? null) : null;
}
