class FixtureDeclaration {
    public readonly name = this.constructor.name;
}

export class TuiActiveZoneDirective extends FixtureDeclaration {}

export class TuiButtonComponent extends FixtureDeclaration {}

export class TuiDataGridDirective extends FixtureDeclaration {}

export class TuiDataGrid extends FixtureDeclaration {
    public static readonly hostDirectives = [TuiDataGridDirective] as const;
}

export class TuiDataListComponent extends FixtureDeclaration {}

export class TuiOtherComponent extends FixtureDeclaration {}

export class TuiPreviewDialogDirective extends FixtureDeclaration {}

export class TuiTextfieldOptionsDirective extends FixtureDeclaration {}

export const TuiActiveZone = [TuiActiveZoneDirective] as const;
export const TuiDataList = [TuiDataListComponent] as const;
export const TuiOther = [TuiDataGridDirective] as const;
export const TuiPreview = [TuiButtonComponent, TuiPreviewDialogDirective] as const;
export const TuiTextfield = [TuiTextfieldOptionsDirective] as const;

const button = [TuiButtonComponent];

export {button as TuiButton};
