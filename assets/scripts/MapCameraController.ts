import { _decorator, Camera, Component, EventMouse, EventTouch, input, Input, math, Node, UITransform, Vec2, Vec3 } from 'cc';

const { ccclass, property } = _decorator;

@ccclass('MapCameraController')
export class MapCameraController extends Component {
    @property({ type: Node })
    public mapNode: Node | null = null;

    @property
    public minOrthoHeight = 240;

    @property
    public maxOrthoHeight = 1600;

    @property
    public zoomSpeed = 0.0015;

    @property
    public dragSpeed = 1;

    @property
    public clampToMap = true;

    private _camera: Camera | null = null;
    private _dragging = false;
    private _touchDragging = false;
    private _pinching = false;
    private _lastPinchDistance = 0;
    private readonly _position = new Vec3();
    private readonly _touchDelta = new Vec2();

    protected onLoad(): void {
        this._camera = this.getComponent(Camera);
    }

    protected onEnable(): void {
        input.on(Input.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
        input.on(Input.EventType.MOUSE_DOWN, this.onMouseDown, this);
        input.on(Input.EventType.MOUSE_MOVE, this.onMouseMove, this);
        input.on(Input.EventType.MOUSE_UP, this.onMouseUp, this);
        input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    protected onDisable(): void {
        input.off(Input.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
        input.off(Input.EventType.MOUSE_DOWN, this.onMouseDown, this);
        input.off(Input.EventType.MOUSE_MOVE, this.onMouseMove, this);
        input.off(Input.EventType.MOUSE_UP, this.onMouseUp, this);
        input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    protected start(): void {
        this.clampCameraPosition();
    }

    private onMouseWheel(event: EventMouse): void {
        if (!this._camera) {
            return;
        }

        const scrollY = event.getScrollY();
        const scale = 1 - scrollY * this.zoomSpeed;
        this._camera.orthoHeight = math.clamp(this._camera.orthoHeight * scale, this.minOrthoHeight, this.maxOrthoHeight);
        this.clampCameraPosition();
    }

    private onMouseDown(event: EventMouse): void {
        if (event.getButton() === EventMouse.BUTTON_LEFT) {
            this._dragging = true;
        }
    }

    private onMouseMove(event: EventMouse): void {
        if (!this._dragging || !this._camera) {
            return;
        }

        const delta = event.getDelta();
        this.panCamera(delta.x, delta.y);
    }

    private onMouseUp(): void {
        this._dragging = false;
    }

    private onTouchStart(event: EventTouch): void {
        const touches = event.getAllTouches();
        this._touchDragging = touches.length === 1;
        this._pinching = touches.length >= 2;
        this._lastPinchDistance = this._pinching ? this.getTouchDistance(touches[0], touches[1]) : 0;
    }

    private onTouchMove(event: EventTouch): void {
        if (!this._camera) {
            return;
        }

        const touches = event.getAllTouches();
        if (touches.length >= 2) {
            const distance = this.getTouchDistance(touches[0], touches[1]);
            if (this._pinching && this._lastPinchDistance > 0 && distance > 0) {
                const scale = this._lastPinchDistance / distance;
                this._camera.orthoHeight = math.clamp(this._camera.orthoHeight * scale, this.minOrthoHeight, this.maxOrthoHeight);
                this.clampCameraPosition();
            }

            this._pinching = true;
            this._touchDragging = false;
            this._lastPinchDistance = distance;
            return;
        }

        if (touches.length === 1 && this._touchDragging && !this._pinching) {
            touches[0].getDelta(this._touchDelta);
            this.panCamera(this._touchDelta.x, this._touchDelta.y);
        }
    }

    private onTouchEnd(): void {
        this._touchDragging = false;
        this._pinching = false;
        this._lastPinchDistance = 0;
    }

    private panCamera(deltaX: number, deltaY: number): void {
        if (!this._camera) {
            return;
        }

        const zoomRatio = this._camera.orthoHeight / 360;
        this.node.getPosition(this._position);
        this._position.x -= deltaX * zoomRatio * this.dragSpeed;
        this._position.y -= deltaY * zoomRatio * this.dragSpeed;
        this.node.setPosition(this._position);
        this.clampCameraPosition();
    }

    private getTouchDistance(first: any, second: any): number {
        const firstLocation = first.getLocation();
        const secondLocation = second.getLocation();
        return Vec2.distance(firstLocation, secondLocation);
    }

    private clampCameraPosition(): void {
        if (!this.clampToMap || !this._camera || !this.mapNode) {
            return;
        }

        const mapTransform = this.mapNode.getComponent(UITransform);
        if (!mapTransform) {
            return;
        }

        const mapSize = mapTransform.contentSize;
        const visibleHeight = this._camera.orthoHeight * 2;
        const visibleWidth = visibleHeight * this._camera.camera.aspect;
        const limitX = Math.max(0, (mapSize.width - visibleWidth) * 0.5);
        const limitY = Math.max(0, (mapSize.height - visibleHeight) * 0.5);

        this.node.getPosition(this._position);
        const mapPosition = this.mapNode.position;
        this._position.x = math.clamp(this._position.x, mapPosition.x - limitX, mapPosition.x + limitX);
        this._position.y = math.clamp(this._position.y, mapPosition.y - limitY, mapPosition.y + limitY);
        this.node.setPosition(this._position);
    }
}
