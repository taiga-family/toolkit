const {execFileSync, spawnSync} = process.getBuiltinModule('node:child_process');
const {readFileSync} = process.getBuiltinModule('node:fs');
const {resolve} = process.getBuiltinModule('node:path');
const npmPath = process.env.npm_execpath;
const packagePath = process.argv[2];

if (!npmPath || !packagePath) {
    throw new Error('Usage: npm run publish -- <package-path>');
}

const manifestPath = resolve(packagePath, 'package.json');
const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
const {name: packageName, version}: {name?: unknown; version?: unknown} =
    typeof manifest === 'object' && manifest !== null ? manifest : {};

const packageVersion = `${packageName}@${version}`;
const {status, stdout} = spawnSync(
    process.execPath,
    [npmPath, 'view', packageVersion, 'version', '--json', '--prefer-online'],
    {encoding: 'utf8'},
);

const isAlreadyPublished = status === 0 && stdout.trim() === JSON.stringify(version);

if (isAlreadyPublished) {
    console.info(`${packageVersion} is already published`);
} else {
    execFileSync(
        process.execPath,
        [npmPath, 'publish', packagePath, '--access=public', '--ignore-scripts'],
        {stdio: 'inherit'},
    );
}
