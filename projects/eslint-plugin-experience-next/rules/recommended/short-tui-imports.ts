import {AST_NODE_TYPES, type TSESTree} from '@typescript-eslint/utils';
import ts from 'typescript';

import {getDecoratorMetadata} from '../utils/angular/get-decorator-metadata';
import {getImportsArray} from '../utils/angular/get-imports-array';
import {createRule} from '../utils/create-rule';
import {getImportedName} from '../utils/imports/get-imported-name';
import {getAliasedSymbolIfNeeded, getSymbolAtNode} from '../utils/typescript/symbols';
import {
    getTypeAwareRuleContext,
    type TypeAwareRuleContext,
} from '../utils/typescript/type-aware-context';

export interface ShortImportsException {
    from: string;
    to: string;
}

export type Options = [
    {
        decorators?: string[];
        exceptions?: ShortImportsException[];
    },
];

export type MessageIds = 'replaceTuiImport';

export const MESSAGE_ID = 'replaceTuiImport';

const DEFAULT_DECORATORS = ['Component', 'Directive', 'NgModule', 'Pipe'];

const DEFAULT_EXCEPTIONS: ShortImportsException[] = [
    {from: 'TuiTextfieldOptionsDirective', to: 'TuiTextfield'},
    {from: 'TuiPreviewDialogDirective', to: 'TuiPreview'},
    {from: 'TuiAccountComponent', to: 'TuiAccountComponent'},
    {from: 'TuiMonthComponent', to: 'TuiMonthComponent'},
    {from: 'TuiIslandDirective', to: 'TuiIsland'},
    {from: 'TuiTableBarsHostComponent', to: 'TuiTableBarsHost'},
];

function canUseShorthand(
    {checker, esTreeNodeToTSNodeMap}: TypeAwareRuleContext,
    source: TSESTree.StringLiteral,
    short: string,
    imported: ts.Symbol,
): boolean {
    const module = getSymbolAtNode(source, checker, esTreeNodeToTSNodeMap);
    const exported = module && checker.tryGetMemberInModuleExports(short, module);

    if (!exported) {
        return false;
    }

    const isTypeOnlyExport = exported.declarations?.some((declaration) =>
        [declaration, declaration.parent.parent].some(
            (node: ts.Node | undefined) =>
                node && 'isTypeOnly' in node && node.isTypeOnly === true,
        ),
    );

    if (isTypeOnlyExport) {
        return false;
    }

    const shorthand = getAliasedSymbolIfNeeded(checker, exported);
    const member = getAliasedSymbolIfNeeded(checker, imported);
    const type = checker.getTypeOfSymbol(shorthand);

    if (checker.isTupleType(type)) {
        return type.getProperties().some((element) => {
            const isRequiredIndex =
                /^\d+$/.test(element.name) &&
                (element.flags & ts.SymbolFlags.Optional) === 0;

            return (
                isRequiredIndex && checker.getTypeOfSymbol(element).getSymbol() === member
            );
        });
    }

    // An array's element type alone cannot tell us whether the value is present.
    const declaration = shorthand.valueDeclaration;
    const initializer =
        declaration && 'initializer' in declaration && declaration.initializer;

    const hasArrayLiteral =
        checker.isArrayType(type) &&
        initializer &&
        typeof initializer === 'object' &&
        'elements' in initializer &&
        Array.isArray(initializer.elements);

    return (
        !!hasArrayLiteral &&
        (initializer.elements as readonly ts.Node[]).some((element) => {
            const symbol = checker.getSymbolAtLocation(element);

            return !!symbol && getAliasedSymbolIfNeeded(checker, symbol) === member;
        })
    );
}

export const rule = createRule<Options, MessageIds>({
    create(
        context,
        [{decorators = DEFAULT_DECORATORS, exceptions = DEFAULT_EXCEPTIONS}],
    ) {
        if (!context.sourceCode.parserServices?.program) {
            return {};
        }

        const typeContext = getTypeAwareRuleContext(context);
        const {checker, esTreeNodeToTSNodeMap, sourceCode} = typeContext;
        const allowedDecorators = new Set(decorators);
        const shorthands = new Map<
            ts.Symbol,
            {
                importDeclaration: TSESTree.ImportDeclaration;
                importedAs: string;
                short: string;
            }
        >();

        return {
            Decorator(decorator: TSESTree.Decorator) {
                if (!shorthands.size) {
                    return;
                }

                const metadata = getDecoratorMetadata(decorator, allowedDecorators);

                if (!metadata) {
                    return;
                }

                const importsArray = getImportsArray(metadata);

                if (!importsArray) {
                    return;
                }

                const imports = importsArray.elements.filter(
                    (el): el is TSESTree.Identifier => {
                        const isIdentifier = el?.type === AST_NODE_TYPES.Identifier;

                        return Boolean(el && isIdentifier);
                    },
                );

                for (const importName of imports) {
                    const symbol = getSymbolAtNode(
                        importName,
                        checker,
                        esTreeNodeToTSNodeMap,
                    );

                    const shorthand = symbol && shorthands.get(symbol);

                    if (!shorthand) {
                        continue;
                    }

                    const {importDeclaration, importedAs, short} = shorthand;
                    const fullText = sourceCode.getText();
                    const regex = new RegExp(String.raw`\b${importedAs}\b`, 'g');
                    const usageCount = (fullText.match(regex) ?? []).length;
                    const shouldDeleteImport = usageCount <= 2;

                    context.report({
                        data: {newName: short, oldName: importedAs},
                        fix(fixer) {
                            const specifierNames = importDeclaration.specifiers
                                .filter(
                                    (clause): clause is TSESTree.ImportSpecifier =>
                                        clause.type === AST_NODE_TYPES.ImportSpecifier &&
                                        clause.importKind !== 'type',
                                )
                                .map((specifier) => getImportedName(specifier));

                            const nextNames = new Set(specifierNames);

                            nextNames.add(short);

                            if (shouldDeleteImport) {
                                nextNames.delete(importedAs);
                            }

                            const typeImports = importDeclaration.specifiers
                                .filter(
                                    (clause): clause is TSESTree.ImportSpecifier =>
                                        clause.type === AST_NODE_TYPES.ImportSpecifier &&
                                        (clause.importKind === 'type' ||
                                            importDeclaration.importKind === 'type'),
                                )
                                .map((specifier) => `type ${getImportedName(specifier)}`);

                            const allNames = [...typeImports, ...[...nextNames].sort()];

                            const newImport = `import { ${allNames.join(
                                ', ',
                            )} } from '${importDeclaration.source.value}';`;

                            const alreadyHasShort = imports.some(
                                (id) => id.name === short,
                            );

                            if (alreadyHasShort) {
                                const currentRange = importName.range;

                                return [
                                    fixer.replaceText(importDeclaration, newImport),
                                    fixer.removeRange(currentRange),
                                ];
                            }

                            return [
                                fixer.replaceText(importDeclaration, newImport),
                                fixer.replaceText(importName, short),
                            ];
                        },
                        messageId: MESSAGE_ID,
                        node: importName,
                    });
                }
            },

            ImportDeclaration(node: TSESTree.ImportDeclaration) {
                const isTaigaValueImport =
                    node.source.value.startsWith('@taiga-ui/') &&
                    node.importKind !== 'type';

                if (!isTaigaValueImport) {
                    return;
                }

                for (const spec of node.specifiers) {
                    const isNamedValueImport =
                        spec.type === AST_NODE_TYPES.ImportSpecifier &&
                        spec.importKind !== 'type';

                    if (!isNamedValueImport) {
                        continue;
                    }

                    const importedAs = getImportedName(spec);
                    const exception = exceptions.find(({from}) => from === importedAs);
                    const short =
                        exception?.to ??
                        importedAs.replace(/^(Tui[A-Z].*)(?:Component|Directive)$/, '$1');

                    if (short === importedAs) {
                        continue;
                    }

                    const symbol = getSymbolAtNode(
                        spec.local,
                        checker,
                        esTreeNodeToTSNodeMap,
                    );

                    const hasShorthand =
                        symbol &&
                        canUseShorthand(typeContext, node.source, short, symbol);

                    if (hasShorthand) {
                        shorthands.set(symbol, {
                            importDeclaration: node,
                            importedAs,
                            short,
                        });
                    }
                }
            },
        };
    },

    meta: {
        defaultOptions: [
            {
                decorators: DEFAULT_DECORATORS,
                exceptions: DEFAULT_EXCEPTIONS,
            },
        ],
        docs: {
            description:
                'Shorten TuiXxxComponent / TuiYyyDirective in Angular metadata (supports configurable decorators and exceptions).',
        },
        fixable: 'code',
        messages: {
            replaceTuiImport:
                'Replace {{oldName}} with {{newName}} in Angular metadata (type imports preserved).',
        },
        schema: [
            {
                additionalProperties: false,
                properties: {
                    decorators: {
                        items: {type: 'string'},
                        type: 'array',
                    },
                    exceptions: {
                        items: {
                            additionalProperties: false,
                            properties: {
                                from: {type: 'string'},
                                to: {type: 'string'},
                            },
                            required: ['from', 'to'],
                            type: 'object',
                        },
                        type: 'array',
                    },
                },
                type: 'object',
            },
        ],
        type: 'suggestion',
    },

    name: 'short-tui-imports',
});

export default rule;
