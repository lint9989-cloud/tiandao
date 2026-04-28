import { _decorator, Component, EventMouse, EventTouch, Input, input, math, UITransform, Vec3, view } from 'cc';

const { ccclass, property } = _decorator;

@ccclass('MapWheelZoom')
export class MapWheelZoom extends Component {
    @property
    zoomSpeed = 0.001;

    @property
    minScale = 0.3;

    @property
    maxScale = 3.0;

    private isDragging = false;
    private activeTouches = new Map<number, Vec3>();
    private pinchStartDistance = 0;
    private pinchStartScale = 1;

    onEnable() {
        input.on(Input.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
        input.on(Input.EventType.MOUSE_DOWN, this.onMouseDown, this);
        input.on(Input.EventType.MOUSE_MOVE, this.onMouseMove, this);
        input.on(Input.EventType.MOUSE_UP, this.onMouseUp, this);
        input.on(Input.EventType.MOUSE_LEAVE, this.onMouseUp, this);
        input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    onDisable() {
        input.off(Input.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
        input.off(Input.EventType.MOUSE_DOWN, this.onMouseDown, this);
        input.off(Input.EventType.MOUSE_MOVE, this.onMouseMove, this);
        input.off(Input.EventType.MOUSE_UP, this.onMouseUp, this);
        input.off(Input.EventType.MOUSE_LEAVE, this.onMouseUp, this);
        input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        this.activeTouches.clear();
    }

    private onMouseWheel(event: EventMouse) {
        const delta = event.getScrollY();
        const currentScale = this.node.scale.x;
        const nextScale = math.clamp(currentScale + delta * this.zoomSpeed, this.minScale, this.maxScale);
        this.node.setScale(nextScale, nextScale, 1);
        this.constrainMapInView();
    }

    private onMouseDown(event: EventMouse) {
        if (event.getButton() === EventMouse.BUTTON_LEFT) {
            this.isDragging = true;
        }
    }

    private onMouseMove(event: EventMouse) {
        if (!this.isDragging) {
            return;
        }

        const dx = event.getDeltaX();
        const dy = event.getDeltaY();
        const pos = this.node.position;
        this.node.setPosition(new Vec3(pos.x + dx, pos.y + dy, pos.z));
        this.constrainMapInView();
    }

    private onMouseUp(event: EventMouse) {
        if (event.getButton() === EventMouse.BUTTON_LEFT || event.getType() === Input.EventType.MOUSE_LEAVE) {
            this.isDragging = false;
        }
    }

    private onTouchStart(event: EventTouch) {
        this.activeTouches.set(event.getID(), this.toTouchPosition(event));

        if (this.activeTouches.size === 1) {
            this.isDragging = true;
            return;
        }

        if (this.activeTouches.size >= 2) {
            this.isDragging = false;
            this.pinchStartDistance = this.getCurrentTouchDistance();
            this.pinchStartScale = this.node.scale.x;
        }
    }

    private onTouchMove(event: EventTouch) {
        this.activeTouches.set(event.getID(), this.toTouchPosition(event));

        if (this.activeTouches.size >= 2) {
            const currentDistance = this.getCurrentTouchDistance();
            if (this.pinchStartDistance > 0 && currentDistance > 0) {
                const scaleRatio = currentDistance / this.pinchStartDistance;
                const nextScale = math.clamp(this.pinchStartScale * scaleRatio, this.minScale, this.maxScale);
                this.node.setScale(nextScale, nextScale, 1);
                this.constrainMapInView();
            }
            return;
        }

        if (this.activeTouches.size === 1 && this.isDragging) {
            const dx = event.getDeltaX();
            const dy = event.getDeltaY();
            const pos = this.node.position;
            this.node.setPosition(new Vec3(pos.x + dx, pos.y + dy, pos.z));
            this.constrainMapInView();
        }
    }

    private onTouchEnd(event: EventTouch) {
        this.activeTouches.delete(event.getID());

        if (this.activeTouches.size >= 2) {
            this.pinchStartDistance = this.getCurrentTouchDistance();
            this.pinchStartScale = this.node.scale.x;
            this.isDragging = false;
            return;
        }

        if (this.activeTouches.size === 1) {
            this.pinchStartDistance = 0;
            this.isDragging = true;
            return;
        }

        this.pinchStartDistance = 0;
        this.isDragging = false;
    }

    private toTouchPosition(event: EventTouch): Vec3 {
        const p = event.getUILocation();
        return new Vec3(p.x, p.y, 0);
    }

    private getCurrentTouchDistance(): number {
        const touches = Array.from(this.activeTouches.values());
        if (touches.length < 2) {
            return 0;
        }
        return Vec3.distance(touches[0], touches[1]);
    }

    private constrainMapInView() {
        const uiTransform = this.node.getComponent(UITransform);
        if (!uiTransform) {
            return;
        }

        const visibleSize = view.getVisibleSize();
        const scaledWidth = uiTransform.contentSize.width * this.node.scale.x;
        const scaledHeight = uiTransform.contentSize.height * this.node.scale.y;

        let x = this.node.position.x;
        let y = this.node.position.y;

        if (scaledWidth <= visibleSize.width) {
            x = 0;
        } else {
            // Allow moving map edge to screen center when map is larger than screen.
            const limitX = scaledWidth * 0.5;
            x = math.clamp(x, -limitX, limitX);
        }

        if (scaledHeight <= visibleSize.height) {
            y = 0;
        } else {
            // Same rule for vertical direction.
            const limitY = scaledHeight * 0.5;
            y = math.clamp(y, -limitY, limitY);
        }

        this.node.setPosition(x, y, this.node.position.z);
    }
}
