import { _decorator, Component, EventTouch, Node, Tween, tween, Vec3 } from 'cc';

const { ccclass, property } = _decorator;

@ccclass('ButtonPressFeedback')
export class ButtonPressFeedback extends Component {
    @property
    pressedScale = 0.92;

    @property
    animDuration = 0.08;

    private normalScale = new Vec3(1, 1, 1);

    onLoad() {
        this.normalScale = this.node.scale.clone();
        this.node.on(Node.EventType.TOUCH_START, this.onPress, this);
        this.node.on(Node.EventType.TOUCH_END, this.onRelease, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onRelease, this);
        this.node.on(Node.EventType.MOUSE_DOWN, this.onPress, this);
        this.node.on(Node.EventType.MOUSE_UP, this.onRelease, this);
        this.node.on(Node.EventType.MOUSE_LEAVE, this.onRelease, this);
    }

    onDestroy() {
        this.node.off(Node.EventType.TOUCH_START, this.onPress, this);
        this.node.off(Node.EventType.TOUCH_END, this.onRelease, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onRelease, this);
        this.node.off(Node.EventType.MOUSE_DOWN, this.onPress, this);
        this.node.off(Node.EventType.MOUSE_UP, this.onRelease, this);
        this.node.off(Node.EventType.MOUSE_LEAVE, this.onRelease, this);
    }

    private onPress() {
        Tween.stopAllByTarget(this.node);
        this.node.setScale(
            this.normalScale.x * this.pressedScale,
            this.normalScale.y * this.pressedScale,
            this.normalScale.z,
        );
    }

    private onRelease(_event?: EventTouch) {
        Tween.stopAllByTarget(this.node);
        tween(this.node)
            .to(this.animDuration, { scale: this.normalScale.clone() })
            .start();
    }
}
