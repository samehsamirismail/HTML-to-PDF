#!/bin/sh
# SEC-18, second layer: containers on this machine cannot reach private, link-local or
# metadata addresses, even if the egress filter fails. Run as root after Docker starts:
#   firewall.sh 10.0.0.5:8443        (the private listener of the app machine)
# Safe to run again. Turn IPv6 off on this machine.
set -eu
app_ip=${1%:*}
app_port=${1##*:}
out=$(ip route show default | awk '{ print $5; exit }')
[ -n "$app_ip" ] && [ -n "$app_port" ] && [ -n "$out" ]

iptables -N SEALED 2>/dev/null || iptables -F SEALED
# Replies to connections that containers were allowed to open.
iptables -A SEALED -m conntrack --ctstate ESTABLISHED,RELATED -j RETURN
iptables -A SEALED -p tcp -d "$app_ip" --dport "$app_port" -j RETURN
for range in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.168.0.0/16 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4; do
  iptables -A SEALED -d "$range" -j DROP
done
iptables -A SEALED -j RETURN

# Only traffic that leaves the machine. Containers still reach egress on their own network.
iptables -C DOCKER-USER -o "$out" -j SEALED 2>/dev/null || iptables -I DOCKER-USER -o "$out" -j SEALED
# Containers have no business with services on this machine itself.
iptables -C INPUT -i br-+ -j DROP 2>/dev/null || iptables -I INPUT -i br-+ -j DROP
echo "Containers can leave through $out to public addresses and to $1."
