import { _decorator, Color, Component, Node, randomRange, Sprite, tween, Vec3 } from 'cc';

const { ccclass, property } = _decorator;

@ccclass('MapVisualEffects')
export class MapVisualEffects extends Component {
    @property
    shadowOffsetX = -12;

    @property
    shadowOffsetY = 0;

    @property
    shadowAlpha = 90;

    @property
    swayAngle = 2;

    @property
    swayMinDuration = 1.8;

    @property
    swayMaxDuration = 2.6;

    onLoad() {
        this.addShadowsForMapChildren();
        this.applyTreeSway();
    }

    lateUpdate() {
        this.syncShadowTransforms();
    }

    private addShadowsForMapChildren() {
        const allNodes = this.node.getComponentsInChildren(Sprite).map((sprite) => sprite.node);

        for (const target of allNodes) {
            if (target === this.node) {
                continue;
            }
            if (target.name.startsWith('__shadow__')) {
                continue;
            }

            const sprite = target.getComponent(Sprite);
            const parent = target.parent;
            if (!sprite || !sprite.spriteFrame || !parent) {
                continue;
            }

            const shadowName = `__shadow__${target.name}`;
            let shadowNode = parent.getChildByName(shadowName);
            let shadowSprite: Sprite | null = null;

            if (!shadowNode) {
                shadowNode = new Node(shadowName);
                shadowSprite = shadowNode.addComponent(Sprite);
                parent.addChild(shadowNode);
            } else {
                shadowSprite = shadowNode.getComponent(Sprite);
                if (!shadowSprite) {
                    shadowSprite = shadowNode.addComponent(Sprite);
                }
            }

            shadowNode.setPosition(target.position.clone().add(new Vec3(this.shadowOffsetX, this.shadowOffsetY, 0)));
            shadowNode.setScale(target.scale);
            shadowNode.angle = target.angle;
            shadowSprite.spriteFrame = sprite.spriteFrame;
            shadowSprite.sizeMode = sprite.sizeMode;
            shadowSprite.color = new Color(0, 0, 0, this.shadowAlpha);

            const targetIndex = target.getSiblingIndex();
            shadowNode.setSiblingIndex(Math.max(0, targetIndex));
            target.setSiblingIndex(shadowNode.getSiblingIndex() + 1);
        }
    }

    private syncShadowTransforms() {
        const allNodes = this.node.getComponentsInChildren(Sprite).map((sprite) => sprite.node);

        for (const target of allNodes) {
            if (target === this.node || target.name.startsWith('__shadow__')) {
                continue;
            }
            const parent = target.parent;
            if (!parent) {
                continue;
            }

            const shadowNode = parent.getChildByName(`__shadow__${target.name}`);
            if (!shadowNode) {
                continue;
            }

            shadowNode.setPosition(target.position.clone().add(new Vec3(this.shadowOffsetX, this.shadowOffsetY, 0)));
            shadowNode.setScale(target.scale);
            shadowNode.angle = target.angle;
        }
    }

    private applyTreeSway() {
        const treeNameRegex = /^a(?:-\d{3})?$/;
        const nodes = this.node.getComponentsInChildren(Sprite).map((sprite) => sprite.node);

        for (const n of nodes) {
            if (!treeNameRegex.test(n.name)) {
                continue;
            }
            if (n.name.startsWith('__shadow__')) {
                continue;
            }

            const duration1 = randomRange(this.swayMinDuration, this.swayMaxDuration);
            const duration2 = randomRange(this.swayMinDuration, this.swayMaxDuration);
            const phase = randomRange(-this.swayAngle * 0.5, this.swayAngle * 0.5);

            n.angle = phase;
            tween(n)
                .to(duration1, { angle: this.swayAngle })
                .to(duration2, { angle: -this.swayAngle })
                .union()
                .repeatForever()
                .start();
        }
    }
}
