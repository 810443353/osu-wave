#pragma once
#include <QtWebSockets/QWebSocket>
#include <QNetworkAccessManager>
#include <QNetworkProxy>
#include <QNetworkReply>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QDateTime>
#include <functional>

// One instance per key. Destroy it before connecting with another key.
class WaveLocal final : public QObject {
    QWebSocket socket;
    QNetworkAccessManager http;
    QByteArray bearer;
    QString base, version;
    QJsonObject state;
    QNetworkRequest request(const QString &url) const {
        QNetworkRequest r{QUrl(url)};
        r.setRawHeader("Authorization", bearer);
        r.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::ManualRedirectPolicy);
        r.setTransferTimeout(4000);
        return r;
    }
    void cover(const QString &id) {
        if (version == id) return;
        version = id;
        art.clear();
        if (id.isEmpty()) return;
        auto *reply = http.get(request("http://" + base + "artwork"));
        connect(reply, &QNetworkReply::finished, this, [this,reply,id] {
            reply->deleteLater();
            if (!active() || version != id || reply->error() ||
                reply->rawHeader("ETag") != id.toLatin1().prepend('"').append('"')) return;
            const auto mime = reply->rawHeader("Content-Type");
            if (mime != "image/jpeg" && mime != "image/png" &&
                mime != "image/webp" && mime != "image/gif") return;
            art = QString::fromLatin1("data:" + mime + ";base64," + reply->readAll().toBase64());
            changed();
        });
    }
public:
    QString art;
    std::function<void()> changed = []{};
    bool active() const { return !state.isEmpty(); }
    const QJsonObject &snapshot() const { return state; }
    double position() const {
        double ms = state["positionMs"].toDouble();
        if (state["playing"].toBool())
            ms += qMax(0.0, QDateTime::currentMSecsSinceEpoch() - state["sampledAt"].toDouble())
                  * state["rate"].toDouble(1);
        return qMin(ms, state["durationMs"].toDouble()) / 1000.0;
    }
    void open(const QString &key) {
        static const QRegularExpression pattern(R"(^([1-9][0-9]{0,4})\.([0-9a-f]{64})$)");
        const auto m = pattern.match(key.trimmed());
        if (!m.hasMatch() || m.captured(1).toInt() > 65535 || !base.isEmpty()) return;
        base = "127.0.0.1:" + m.captured(1) + "/v1/";
        bearer = "Bearer " + m.captured(2).toLatin1();
        const QNetworkProxy direct(QNetworkProxy::NoProxy);
        socket.setProxy(direct);
        http.setProxy(direct);
        socket.setMaxAllowedIncomingMessageSize(16384);
        connect(&socket, &QWebSocket::textMessageReceived, this, [this](const QString &json) {
            const auto s = QJsonDocument::fromJson(json.toUtf8()).object();
            if (!s["playing"].isBool()) { socket.close(); return; }
            state = s;
            cover(s["artworkVersion"].toString());
            changed();
        });
        connect(&socket, &QWebSocket::disconnected, this, [this] {
            state = QJsonObject();
            bearer.clear();
            cover(QString());
            changed();
        });
        socket.open(request("ws://" + base + "events"));
    }
    // true consumes the UI action, including a denied seek. Never replay it via DBus.
    bool command(const QString &action, double seconds = 0) {
        if (!active()) return false;
        QJsonObject body{{"action", action}};
        if (action == "seek") {
            if (!state["canSeek"].toBool()) return true;
            body["trackId"] = state["trackId"];
            body["value"] = qRound64(seconds * 1000);
        }
        auto r = request("http://" + base + "command");
        r.setRawHeader("Content-Type", "application/json");
        auto *reply = http.post(r, QJsonDocument(body).toJson(QJsonDocument::Compact));
        connect(reply, &QNetworkReply::finished, reply, &QObject::deleteLater);
        return true;
    }
};
