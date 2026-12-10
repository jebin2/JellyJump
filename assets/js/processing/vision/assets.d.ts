// Vite turns an import ending in `?url` into the URL of the file it names,
// copied into the build with a hashed name (FaceTracker's engine and model).
declare module '*?url' {
    const url: string;
    export default url;
}
