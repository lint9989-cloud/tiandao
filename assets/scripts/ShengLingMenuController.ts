import { _decorator, Button, Component, Node } from 'cc';

const { ccclass } = _decorator;

@ccclass('ShengLingMenuController')
export class ShengLingMenuController extends Component {
    private uiRoot: Node | null = null;
    private btnShengLing: Node | null = null;
    private btnTianDao: Node | null = null;
    private subMenu: Node | null = null;
    private btnBack: Node | null = null;

    onLoad() {
        this.uiRoot = this.node.parent;
        if (!this.uiRoot) return;

        this.btnShengLing = this.uiRoot.getChildByName('BtnShengLing');
        this.btnTianDao = this.uiRoot.getChildByName('BtnTianDao');
        this.subMenu = this.uiRoot.getChildByName('ShengLingMenuPanel');

        if (this.subMenu) {
            this.btnBack = this.subMenu.getChildByName('BtnBackMainMenu');
        }

        this.node.on(Button.EventType.CLICK, this.enterSubMenu, this);
        if (this.btnBack) {
            this.btnBack.on(Button.EventType.CLICK, this.backToMainMenu, this);
        }
    }

    onDestroy() {
        this.node.off(Button.EventType.CLICK, this.enterSubMenu, this);
        if (this.btnBack) {
            this.btnBack.off(Button.EventType.CLICK, this.backToMainMenu, this);
        }
    }

    private enterSubMenu() {
        if (!this.subMenu || !this.btnShengLing || !this.btnTianDao) return;
        this.btnShengLing.active = false;
        this.btnTianDao.active = false;
        this.subMenu.active = true;
    }

    private backToMainMenu() {
        if (!this.subMenu || !this.btnShengLing || !this.btnTianDao) return;
        this.subMenu.active = false;
        this.btnShengLing.active = true;
        this.btnTianDao.active = true;
    }
}
