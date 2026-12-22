import QtQuick
import QtQuick.Layouts
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore

PlasmoidItem {
    id: root
    preferredRepresentation: fullRepresentation
    readonly property bool inPanel: Plasmoid.formFactor === PlasmaCore.Types.Horizontal
    property int slotWidth: 0
    property string picture: ""
    property string revision: ""
    property bool busy: false
    Layout.minimumWidth: slotWidth
    Layout.preferredWidth: slotWidth
    Layout.maximumWidth: slotWidth
    toolTipMainText: "osu!wave"
    function request(command) {
        if (!inPanel || (command === "frame" && busy)) return
        const update = command === "frame"
        const xhr = new XMLHttpRequest()
        if (update) busy = true
        xhr.onreadystatechange = function() {
            if (xhr.readyState !== XMLHttpRequest.DONE || !update) return
            busy = false
            let delay = 4000
            try {
                if (xhr.status !== 200) throw Error()
                const data = JSON.parse(xhr.responseText)
                if (data.image && inPanel) {
                    picture = data.image
                    slotWidth = data.width
                    revision = data.id
                }
                delay = 15
            } catch (e) {
                picture = ""
                revision = ""
                slotWidth = 0
            }
            retry.interval = delay
            retry.restart()
        }
        xhr.open("POST", "http://127.0.0.1:__PORT__/" + command)
        xhr.setRequestHeader("X-Wave-Panel", "__TOKEN__")
        xhr.send(update ? revision : "")
    }
    Timer { id: retry; interval: 100; running: true; onTriggered: root.request("frame") }
    onInPanelChanged: if (inPanel) retry.restart()
    fullRepresentation: Item {
        Layout.minimumWidth: root.slotWidth
        Layout.preferredWidth: root.slotWidth
        Layout.maximumWidth: root.slotWidth
        Image {
            id: art
            anchors.centerIn: parent
            width: parent.width
            height: parent.height
            fillMode: Image.PreserveAspectFit
            source: root.inPanel ? root.picture : ""
            cache: false
            MouseArea {
                anchors.centerIn: parent
                width: art.paintedWidth
                height: art.paintedHeight
                enabled: root.picture.length > 0
                hoverEnabled: true
                onEntered: root.request("enter")
                onExited: root.request("leave")
                onClicked: mouse => root.request("click/" + Math.floor(1000*mouse.x/width) + "/" + Math.floor(1000*mouse.y/height))
                onWheel: wheel => root.request(wheel.angleDelta.y > 0 ? "up" : "down")
            }
        }
    }
}
