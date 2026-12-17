import SwiftUI

struct RoomView: View {
    @ObservedObject var room: ListeningRoom
    @ObservedObject var player: Player
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var browser
    @State private var invitation = ""
    @State private var copied = false

    var body: some View {
        NavigationStack {
            List {
                if let wire = room.wire {
                    connected(wire)
                } else {
                    if !room.message.isEmpty { Text(room.message).foregroundStyle(.secondary) }
                    lobby
                }
            }
            .navigationTitle("Listening Room").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button(L("К плееру", "Back to player")) { dismiss() } }
        }
    }

    @ViewBuilder private var lobby: some View {
        Section {
            if let profile = room.profile {
                HStack {
                    Text(verbatim: profile.username).bold()
                    Spacer()
                    Button(L("Выйти из osu!", "Sign out")) { room.logout() }
                }
            } else {
                Button { Task { await room.login(browser) } } label: {
                    Label(L("Войти через osu!", "Sign in with osu!"), systemImage: "safari")
                }.disabled(room.busy)
                if room.busy { ProgressView() }
            }
        } header: {
            Text(L("Слушайте вдвоём", "Listen with a friend"))
        } footer: {
            Text(L("Вход откроется в браузере. Друг увидит твой ник и ID osu!. Музыка остаётся на устройствах. Для синхронизации нужны одинаковые аудиофайлы.",
                   "Sign in through your browser. Your friend will see your osu! name and ID. Both devices need the same recording. Audio stays on each device."))
        }
        if room.profile != nil {
            Section {
                Button { copied = false; room.start() } label: {
                    Label(L("Создать комнату", "Create room"), systemImage: "plus.circle")
                }
            } footer: { Text(L("Отправь личный код другу и подтверди его запрос.", "Share the private code with your friend and approve their request.")) }
            Section(L("Есть приглашение?", "Have an invite?")) {
                TextField(L("Код комнаты", "Room code"), text: $invitation)
                    .textInputAutocapitalization(.characters).autocorrectionDisabled().font(.body.monospaced())
                Button(L("Подключиться", "Join room")) { room.start(invite: invitation); invitation = "" }
                    .disabled(invitation.isEmpty)
            }
        }
    }

    @ViewBuilder private func connected(_ wire: RoomWire) -> some View {
        Section {
            if let other = wire.other {
                Text(verbatim: "\(other.username)  ·  #\(other.id)").font(.headline)
            }
            switch wire.phase {
            case .connecting: Label(L("Подключение…", "Connecting…"), systemImage: "network")
            case .waiting:
                Text(L("Ждём друга", "Waiting for a friend"))
                Button {
                    UIPasteboard.general.string = room.code
                    copied = true
                } label: {
                    HStack {
                        Text(verbatim: room.code).font(.body.monospaced().bold()).lineLimit(1).minimumScaleFactor(0.7)
                        Spacer()
                        Image(systemName: copied ? "checkmark" : "doc.on.doc")
                    }
                }.accessibilityHint(L("Скопировать код", "Copy code"))
                Text(L("Код действует 10 минут. Отправь его только другу.", "The code expires in 10 minutes. Share it privately.")).font(.footnote).foregroundStyle(.secondary)
            case .request, .pending:
                Text(L("Сверьте код с другом", "Check this code with your friend"))
                Text(verbatim: wire.digits).font(.title2.monospaced().bold())
                if wire.host {
                    Button(L("Впустить", "Admit")) { wire.accept() }
                    Button(L("Отклонить", "Decline"), role: .destructive) { wire.reject() }
                } else { Text(L("Ждём подтверждения ведущего", "Waiting for the host to accept")) }
            case .reconnecting: Text(L("Восстанавливаем соединение…", "Reconnecting…"))
            case .live:
                Text(wire.host ? L("Ты ведущий · 2 из 2", "You’re the host · 2 of 2") : L("Ты слушатель · 2 из 2", "You’re listening · 2 of 2"))
                if wire.host {
                    Toggle(L("Разрешить переключение треков", "Let guest skip tracks"), isOn: Binding(get: { room.permit }, set: room.setPermit))
                }
            default: EmptyView()
            }
        }
        if wire.phase == .live {
            Section(L("Сейчас играет", "Now playing")) {
                if let track = wire.host ? player.current?.sharedTrack : room.track {
                    trackRow(track, link: room.missing)
                    if room.missing {
                        Text(L("Нужна та же запись. Скачай карту на osu! и добавь её через «Импорт». Пока ждём следующий трек.", "Recording missing. Download the map on osu! and use Import. We’ll wait for the next track."))
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                } else {
                    Text(wire.host ? L("Выбери карту с ID osu! в библиотеке.", "Choose a map with an osu! set ID in the library.") : L("Ждём трек ведущего", "Waiting for the host to play a map"))
                }
                if !wire.host {
                    HStack {
                        Button { player.skip(-1) } label: { Image(systemName: "backward.end.fill") }.disabled(!room.permit)
                        Spacer()
                        Button(room.held ? L("Догнать", "Catch up") : L("Пауза у меня", "Pause for me")) { room.setHeld(!room.held) }
                        Spacer()
                        Button { player.skip(1) } label: { Image(systemName: "forward.end.fill") }.disabled(!room.permit)
                    }.buttonStyle(.borderless)
                }
            }
            if let page = room.page {
                Section(L("Очередь ведущего", "Host’s queue")) {
                    ForEach(page.items.indices, id: \.self) { i in
                        let song = page.items[i]
                        trackRow(song, link: !room.library.containsSet(song.setId))
                    }
                    if page.total > 4 {
                        HStack {
                            Button { wire.requestPage(page.start / 4 - 1) } label: { Image(systemName: "chevron.left") }.disabled(page.start == 0)
                            Spacer()
                            Text(verbatim: "\(page.start+1)–\(page.start+page.items.count) / \(page.total)")
                            Spacer()
                            Button { wire.requestPage(page.start / 4 + 1) } label: { Image(systemName: "chevron.right") }.disabled(page.start+4 >= page.total)
                        }.buttonStyle(.borderless)
                    }
                }
            }
        }
        Section {
            Button(wire.host ? L("Закрыть комнату", "End room") : L("Выйти из комнаты", "Leave room"), role: .destructive) { wire.finish() }
        }
    }

    private func trackRow(_ song: RoomTrack, link: Bool) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                Text(verbatim: song.title.isEmpty ? "#\(song.setId)" : song.title).font(.headline)
                Text(verbatim: song.artist).font(.subheadline).foregroundStyle(.secondary)
            }.lineLimit(2)
            Spacer()
            if link, let url = URL(string: "https://osu.ppy.sh/beatmapsets/\(song.setId)") {
                Link(L("На osu!", "Get on osu!"), destination: url).font(.subheadline.bold()).fixedSize()
            }
        }
    }
}
