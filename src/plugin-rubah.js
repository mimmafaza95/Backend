export default function ({ types: t }) {
    return {
        visitor: {
            MemberExpression(path) {
                // Memeriksa apakah ini adalah import.meta.url
                if (
                    t.isMemberExpression(path.node) &&
                    path.node.object.name === 'import' &&
                    path.node.property.name === 'meta'
                ) {
                    // Ganti dengan __dirname
                    path.replaceWith(t.identifier('__dirname'));
                }
            },
        },
    };
}