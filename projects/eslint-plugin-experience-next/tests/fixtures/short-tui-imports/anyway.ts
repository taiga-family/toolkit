export class TuiAnywayComponent {
    public readonly name = this.constructor.name;
}

export const TuiAnyway = [TuiAnywayComponent] as const;
