import { _decorator, Color, Component, Node, Sprite, Vec3 } from 'cc';

const { ccclass, property } = _decorator;

@ccclass('ShengLingSubMenuOutline')
export class ShengLingSubMenuOutline extends Component {
    @property
    outlineScale = 1.08;

    @property
    outlineAlpha = 220;

    private outlined = false;

    onLoad() {
        this.node.on(Node.EventType.TOUCH_END, this.onTapPanel, this);
        this.node.on(Node.EventType.MOUSE_UP, this.onTapPanel, this);
    }

    onDestroy() {
        this.node.off(Node.EventType.TOUCH_END, this.onTapPanel, this);
        this.node.off(Node.EventType.MOUSE_UP, this.onTapPanel, this);
    }

    private onTapPanel() {
        if (this.outlined) {
            return;
        }
        this.applyOutlineToSprites();
        this.outlined = true;
    }

    private applyOutlineToSprites() {
        const sprites = this.node.getComponentsInChildren(Sprite);
        const backButton = this.node.getChildByName('BtnBackMainMenu');

        for (const sprite of sprites) {
            const target = sprite.node;
            if (target === this.node || target.name.startsWith('__outline__')) {
                continue;
            }
            if (backButton && (target === backButton || target.parent === backButton)) {
                continue;
            }

            const parent = target.parent;
            if (!parent || !sprite.spriteFrame) {
                continue;
            }

            const outlineName = `__outline__${target.name}`;
            let outlineNode = parent.getChildByName(outlineName);
            let outlineSprite: Sprite | null = null;

            if (!outlineNode) {
                outlineNode = new Node(outlineName);
                outlineSprite = outlineNode.addComponent(Sprite);
                parent.addChild(outlineNode);
            } else {
                outlineSprite = outlineNode.getComponent(Sprite);
                if (!outlineSprite) {
                    outlineSprite = outlineNode.addComponent(Sprite);
                }
            }

            outlineNode.setPosition(target.position.clone());
            outlineNode.setScale(new Vec3(
                target.scale.x * this.outlineScale,
                target.scale.y * this.outlineScale,
                target.scale.z,
            ));
            outlineNode.angle = target.angle;

            outlineSprite.spriteFrame = sprite.spriteFrame;
            outlineSprite.sizeMode = sprite.sizeMode;
            outlineSprite.color = new Color(255, 0, 0, this.outlineAlpha);

            const targetIndex = target.getSiblingIndex();
            outlineNode.setSiblingIndex(Math.max(0, targetIndex));
            target.setSiblingIndex(outlineNode.getSiblingIndex() + 1);
        }
    }
}
