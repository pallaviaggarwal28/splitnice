#!/bin/sh

current_directory=$(pwd)
cd /home/r2d2/Documents/projects/splitnice
cd backend
minikube image build ./ -t localhost/splitnice-backend -f Dockerfile
# cd ../frontend
# minikube image build ./ -t localhost/splitnice-frontend -f Dockerfile --push latest
cd "../k8s/main"
kubectl apply -k .
cd "../database"
kubectl apply -k .
cd "../backend"
# For Gateway API
kubectl apply --server-side -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.4.1/standard-install.yaml 
kubectl apply -k .
# cd "../frontend"
# kubectl apply -k .
