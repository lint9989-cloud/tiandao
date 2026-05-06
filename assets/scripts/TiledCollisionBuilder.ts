import {
    _decorator,
    BoxCollider2D,
    Component,
    ERigidBody2DType,
    EPhysics2DDrawFlags,
    Node,
    PhysicsSystem2D,
    RigidBody2D,
    Size,
    TiledMap,
    TiledMapAsset,
    TiledObjectGroup,
    UITransform,
    Vec2,
} from 'cc';

const { ccclass, property } = _decorator;

type XmlAttrs = Record<string, string>;

interface TmxObject {
    id: number;
    gid: number;
    width: number;
    height: number;
}

interface TmxLayer {
    name: string;
    width: number;
    height: number;
    gids: number[];
}

interface MapInfo {
    width: number;
    height: number;
    tileWidth: number;
    tileHeight: number;
}

interface RectShape {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface TilesetInfo {
    firstGid: number;
    source: string;
}

interface ParsedTileset {
    firstGid: number;
    source: string;
    tileWidth: number;
    tileHeight: number;
    tileShapes: Map<number, RectShape[]>;
}

@ccclass('TiledCollisionBuilder')
export class TiledCollisionBuilder extends Component {
    @property
    public generatedTileColliderRootName = 'AutoTileColliders';

    @property
    public showDebugDraw = false;

    @property
    public logResult = true;

    protected start(): void {
        this.build();
    }

    public build(): void {
        const tiledMap = this.getComponent(TiledMap);
        const mapAsset = tiledMap?.tmxAsset;
        if (!mapAsset) {
            this.warn('No TiledMap asset found on this node.');
            return;
        }

        const mapInfo = this.parseMapInfo(mapAsset.tmxXmlStr);
        if (!mapInfo) {
            this.warn('Invalid TMX map info.');
            return;
        }

        const tilesets = this.parseTilesets(mapAsset)
            .map((tileset) => this.parseTileset(mapAsset, tileset))
            .filter((tileset): tileset is ParsedTileset => !!tileset && tileset.tileShapes.size > 0);
        if (tilesets.length === 0) {
            this.warn('No TSX collision data found.');
            return;
        }

        const objectLayer = this.findObjectLayerNode();
        const objects = this.parseObjects(mapAsset.tmxXmlStr);
        const layers = this.parseLayers(mapAsset.tmxXmlStr);
        const generatedRoot = this.resetGeneratedRoot();
        const objectSummary = new Map<string, number>();
        const tileSummary = new Map<string, number>();

        const objectColliderCount = objectLayer
            ? this.buildObjectColliders(objectLayer, objects, tilesets, objectSummary)
            : 0;
        const tileColliderCount = this.buildTileColliders(generatedRoot, layers, tilesets, mapInfo, tileSummary);

        PhysicsSystem2D.instance.enable = true;
        PhysicsSystem2D.instance.debugDrawFlags = this.showDebugDraw
            ? EPhysics2DDrawFlags.Shape
            : EPhysics2DDrawFlags.None;

        if (this.logResult) {
            console.log(
                `[TiledCollisionBuilder] built ${objectColliderCount} object colliders (${this.formatSummary(objectSummary)}) `
                + `and ${tileColliderCount} tile colliders (${this.formatSummary(tileSummary)}) from TMX/TSX.`,
            );
        }
    }

    private findObjectLayerNode() {
        const stack = [...this.node.children];
        while (stack.length > 0) {
            const current = stack.shift();
            if (!current) {
                continue;
            }
            if (current.getComponent(TiledObjectGroup)) {
                return current;
            }
            stack.push(...current.children);
        }
        return null;
    }

    private parseMapInfo(tmxText: string): MapInfo | null {
        const attrs = this.attrs(tmxText.match(/<map\s+([^>]*?)>/)?.[1] ?? '');
        const width = Number(attrs.width);
        const height = Number(attrs.height);
        const tileWidth = Number(attrs.tilewidth);
        const tileHeight = Number(attrs.tileheight);

        if (![width, height, tileWidth, tileHeight].every(Number.isFinite)) {
            return null;
        }

        return { width, height, tileWidth, tileHeight };
    }

    private parseTilesets(mapAsset: TiledMapAsset): TilesetInfo[] {
        return [...mapAsset.tmxXmlStr.matchAll(/<tileset\s+([^>]*?)\/?>/g)]
            .map((match) => this.attrs(match[1]))
            .filter((attrs) => attrs.firstgid && attrs.source)
            .map((attrs) => ({
                firstGid: Number(attrs.firstgid),
                source: attrs.source,
            }));
    }

    private parseTileset(mapAsset: TiledMapAsset, tileset: TilesetInfo): ParsedTileset | null {
        const normalizedSource = this.normalizePath(tileset.source);
        const fileIndex = mapAsset.tsxFileNames.findIndex((fileName) => this.normalizePath(fileName).endsWith(normalizedSource));
        const tsxFile = fileIndex >= 0 ? mapAsset.tsxFiles[fileIndex] : null;
        const text = tsxFile?.text ?? '';
        if (!text) {
            return null;
        }

        const tilesetAttrs = this.attrs(text.match(/<tileset\s+([^>]*?)>/)?.[1] ?? '');
        const tileWidth = Number(tilesetAttrs.tilewidth);
        const tileHeight = Number(tilesetAttrs.tileheight);
        const tileShapes = new Map<number, RectShape[]>();

        for (const tileMatch of text.matchAll(/<tile\s+([^>]*?)>([\s\S]*?)<\/tile>/g)) {
            const tileAttrs = this.attrs(tileMatch[1]);
            const tileId = Number(tileAttrs.id);
            const shapes: RectShape[] = [];

            for (const objectMatch of tileMatch[2].matchAll(/<object\s+([^>]*?)(?:\/>|>[\s\S]*?<\/object>)/g)) {
                const objectAttrs = this.attrs(objectMatch[1]);
                if (objectAttrs.width && objectAttrs.height) {
                    shapes.push({
                        x: Number(objectAttrs.x ?? 0),
                        y: Number(objectAttrs.y ?? 0),
                        width: Number(objectAttrs.width),
                        height: Number(objectAttrs.height),
                    });
                }
            }

            if (Number.isFinite(tileId) && shapes.length > 0) {
                tileShapes.set(tileId, shapes);
            }
        }

        if (!Number.isFinite(tileWidth) || !Number.isFinite(tileHeight) || tileShapes.size === 0) {
            return null;
        }

        return {
            firstGid: tileset.firstGid,
            source: tileset.source,
            tileWidth,
            tileHeight,
            tileShapes,
        };
    }

    private parseObjects(tmxText: string): TmxObject[] {
        const objects: TmxObject[] = [];

        for (const match of tmxText.matchAll(/<object\s+([^>]*?)(?:\/>|>[\s\S]*?<\/object>)/g)) {
            const attrs = this.attrs(match[1]);
            const id = Number(attrs.id);
            const gid = Number(attrs.gid);
            const width = Number(attrs.width);
            const height = Number(attrs.height);

            if ([id, gid, width, height].every(Number.isFinite)) {
                objects.push({ id, gid: this.clearGidFlags(gid), width, height });
            }
        }

        return objects;
    }

    private parseLayers(tmxText: string): TmxLayer[] {
        const layers: TmxLayer[] = [];

        for (const layerMatch of tmxText.matchAll(/<layer\s+([^>]*?)>([\s\S]*?)<\/layer>/g)) {
            const attrs = this.attrs(layerMatch[1]);
            const width = Number(attrs.width);
            const height = Number(attrs.height);
            const csv = layerMatch[2].match(/<data[^>]*encoding="csv"[^>]*>([\s\S]*?)<\/data>/)?.[1] ?? '';
            const gids = csv
                .split(',')
                .map((value) => Number(value.trim()))
                .filter((value) => Number.isFinite(value));

            if (Number.isFinite(width) && Number.isFinite(height) && gids.length > 0) {
                layers.push({
                    name: attrs.name ?? '',
                    width,
                    height,
                    gids: gids.map((gid) => this.clearGidFlags(gid)),
                });
            }
        }

        return layers;
    }

    private buildObjectColliders(
        objectLayer: Node,
        objects: TmxObject[],
        tilesets: ParsedTileset[],
        summary: Map<string, number>,
    ): number {
        let colliderCount = 0;

        for (const object of objects) {
            const tileset = this.findTilesetByGid(object.gid, tilesets);
            if (!tileset) {
                continue;
            }

            const tileId = this.toLocalTileId(object.gid, tileset.firstGid);
            const shapes = tileset.tileShapes.get(tileId);
            if (!shapes || shapes.length === 0) {
                continue;
            }

            const targetNode = objectLayer.getChildByName(`img${object.id}`);
            if (!targetNode) {
                continue;
            }

            this.ensureBody(targetNode, ERigidBody2DType.Static);

            for (let i = 0; i < shapes.length; i++) {
                this.applyObjectBoxCollider(targetNode, i, shapes[i], tileset, object);
                this.addSummary(summary, tileset.source);
                colliderCount++;
            }
        }

        return colliderCount;
    }

    private buildTileColliders(
        root: Node,
        layers: TmxLayer[],
        tilesets: ParsedTileset[],
        mapInfo: MapInfo,
        summary: Map<string, number>,
    ): number {
        let colliderCount = 0;
        const mapPixelWidth = mapInfo.width * mapInfo.tileWidth;
        const mapPixelHeight = mapInfo.height * mapInfo.tileHeight;

        for (const layer of layers) {
            for (let index = 0; index < layer.gids.length; index++) {
                const gid = layer.gids[index];
                if (gid === 0) {
                    continue;
                }

                const tileset = this.findTilesetByGid(gid, tilesets);
                if (!tileset) {
                    continue;
                }

                const tileId = this.toLocalTileId(gid, tileset.firstGid);
                const shapes = tileset.tileShapes.get(tileId);
                if (!shapes || shapes.length === 0) {
                    continue;
                }

                const column = index % layer.width;
                const row = Math.floor(index / layer.width);
                const tileTopLeftX = column * mapInfo.tileWidth;
                const tileTopLeftY = (row + 1) * mapInfo.tileHeight - tileset.tileHeight;

                for (let shapeIndex = 0; shapeIndex < shapes.length; shapeIndex++) {
                    const shape = shapes[shapeIndex];
                    const centerX = tileTopLeftX + shape.x + shape.width * 0.5;
                    const centerY = tileTopLeftY + shape.y + shape.height * 0.5;
                    const colliderNode = new Node(`${layer.name}_${column}_${row}_${shapeIndex}`);

                    colliderNode.setParent(root);
                    colliderNode.setPosition(centerX - mapPixelWidth * 0.5, mapPixelHeight * 0.5 - centerY);
                    this.ensureBody(colliderNode, ERigidBody2DType.Static);

                    const collider = colliderNode.addComponent(BoxCollider2D);
                    collider.sensor = false;
                    collider.offset = Vec2.ZERO;
                    collider.size = new Size(shape.width, shape.height);
                    collider.apply();
                    this.addSummary(summary, tileset.source);
                    colliderCount++;
                }
            }
        }

        return colliderCount;
    }

    private findTilesetByGid(gid: number, tilesets: ParsedTileset[]): ParsedTileset | null {
        let result: ParsedTileset | null = null;
        for (const tileset of tilesets) {
            if (gid >= tileset.firstGid && (!result || tileset.firstGid > result.firstGid)) {
                result = tileset;
            }
        }
        return result;
    }

    private resetGeneratedRoot(): Node {
        const existing = this.node.getChildByName(this.generatedTileColliderRootName);
        if (existing) {
            existing.destroy();
        }

        const root = new Node(this.generatedTileColliderRootName);
        root.setParent(this.node);
        root.setPosition(0, 0);
        return root;
    }

    private applyBoxCollider(
        targetNode: any,
        shapeIndex: number,
        shape: RectShape,
        tileset: ParsedTileset,
        object: TmxObject,
    ): void {
        const uiTransform = targetNode.getComponent(UITransform);
        const visualWidth = uiTransform?.contentSize.width || object.width || tileset.tileWidth;
        const visualHeight = uiTransform?.contentSize.height || object.height || tileset.tileHeight;
        const anchorX = uiTransform?.anchorPoint.x ?? 0.5;
        const anchorY = uiTransform?.anchorPoint.y ?? 0.5;
        const scaleX = visualWidth / tileset.tileWidth;
        const scaleY = visualHeight / tileset.tileHeight;

        const colliders = targetNode.getComponents(BoxCollider2D);
        const collider = colliders[shapeIndex] ?? targetNode.addComponent(BoxCollider2D);
        const centerX = shape.x + shape.width * 0.5;
        const centerY = shape.y + shape.height * 0.5;

        collider.sensor = false;
        collider.offset = new Vec2(
            centerX * scaleX - visualWidth * anchorX,
            (tileset.tileHeight - centerY) * scaleY - visualHeight * anchorY,
        );
        collider.size = new Size(shape.width * scaleX, shape.height * scaleY);
        collider.apply();
    }

    private applyObjectBoxCollider(
        targetNode: Node,
        shapeIndex: number,
        shape: RectShape,
        tileset: ParsedTileset,
        object: TmxObject,
    ): void {
        this.applyBoxCollider(targetNode, shapeIndex, shape, tileset, object);
    }

    private ensureBody(targetNode: Node, fallbackType: ERigidBody2DType): void {
        let body = targetNode.getComponent(RigidBody2D);
        if (!body) {
            body = targetNode.addComponent(RigidBody2D);
            body.type = fallbackType;
        }
    }

    private toLocalTileId(gid: number, firstGid: number): number {
        return this.clearGidFlags(gid) - firstGid;
    }

    private clearGidFlags(gid: number): number {
        return gid & ~(0x80000000 | 0x40000000 | 0x20000000 | 0x10000000);
    }

    private attrs(text: string): XmlAttrs {
        const attrs: XmlAttrs = {};
        for (const match of text.matchAll(/([\w:-]+)="([^"]*)"/g)) {
            attrs[match[1]] = match[2];
        }
        return attrs;
    }

    private normalizePath(path: string): string {
        return path.replace(/\\/g, '/').toLowerCase();
    }

    private addSummary(summary: Map<string, number>, source: string): void {
        summary.set(source, (summary.get(source) ?? 0) + 1);
    }

    private formatSummary(summary: Map<string, number>): string {
        if (summary.size === 0) {
            return 'none';
        }

        return [...summary.entries()]
            .map(([source, count]) => `${source}:${count}`)
            .join(', ');
    }

    private warn(message: string): void {
        console.warn(`[TiledCollisionBuilder] ${message}`);
    }
}
